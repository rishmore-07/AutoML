[CmdletBinding()]
param(
    [ValidateSet('All', 'Frontend', 'Backend', 'Postgres', 'Browser')]
    [string]$Suite = 'All',
    [switch]$Browser,
    [switch]$ReuseFrontendInstall,
    [string]$BrowserTestFilter,
    [string]$PostgresTestFilter
)

$ErrorActionPreference = 'Stop'
if ($Suite -eq 'Browser') { $Browser = $true }
if ($Browser -and $Suite -notin 'All', 'Browser') { throw 'Browser verification requires a frontend build and disposable backend stack.' }
if ($BrowserTestFilter -and -not $Browser) { throw 'BrowserTestFilter requires browser verification.' }
if ($PostgresTestFilter -and $Suite -notin 'All','Postgres') { throw 'PostgresTestFilter requires PostgreSQL verification.' }
if ($ReuseFrontendInstall -and $Suite -notin 'All', 'Frontend', 'Browser') { throw 'Frontend installation can only be reused in a suite that checks the frontend.' }
$npm = if ($env:OS -eq 'Windows_NT') { 'npm.cmd' } else { 'npm' }
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'backend-context.ps1')
$overall = [Diagnostics.Stopwatch]::StartNew()

function Invoke-Step([string]$Label, [string]$Program, [string[]]$Arguments) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    Write-Host "`n$Label"
    & $Program @Arguments
    $code = $LASTEXITCODE
    Write-Host ('{0} exited {1} in {2:N2}s' -f $Label, $code, $timer.Elapsed.TotalSeconds)
    if ($code -ne 0) { throw "$Label failed with exit $code." }
}

function Save-ProcessEnvironment([string[]]$Names) {
    $values = @{}
    foreach ($name in $Names) { $values[$name] = [Environment]::GetEnvironmentVariable($name) }
    return $values
}

function Restore-ProcessEnvironment([hashtable]$Values) {
    foreach ($name in $Values.Keys) {
        if ($null -eq $Values[$name]) {
            Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($name, $Values[$name])
        }
    }
}

function Test-RepositoryHygiene {
    foreach ($path in '.env.database.example', 'backend/.env.example', 'frontend/.env.example') {
        git ls-files --error-unmatch -- $path | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Expected tracked template $path." }
    }
    foreach ($path in '.env.database', 'backend/.env', 'frontend/.env.local', 'secrets.key',
        'db.pgdump', 'pgdata/PG_VERSION', 'local.sqlite3', 'uploads/scratch.csv', 'artifacts/model.onnx') {
        git check-ignore --quiet -- $path
        if ($LASTEXITCODE -ne 0) { throw "Expected $path to be ignored." }
    }
    $unexpected = git ls-files | Where-Object {
        $_ -match '(^|/)\.env($|\.)' -and $_ -notmatch '\.example$' -or
        $_ -match '(^|/)(pgdata|node_modules|\.next|artifacts|uploads)/|\.(pem|key|pfx|p12|pgdump|sqlite\w*|onnx|pkl|joblib)$'
    }
    if ($LASTEXITCODE -ne 0 -or $unexpected) { throw 'Unexpected secret or generated file in the Git index.' }
    $signature = '-----BEGIN ([A-Z]+ )*PRIVATE KEY-----|(gh[pousr]_|github_pat_|sk_live_|sk-proj-|sk-ant-|AIza|AKIA|ASIA)[A-Za-z0-9_-]{12,}'
    git grep -I -l -E --untracked --exclude-standard -e $signature | Out-Null
    if ($LASTEXITCODE -ne 1) { throw 'Repository credential signature scan failed or found a match.' }
    Write-Host 'Repository hygiene passed (exit 0).'
}

function Test-Frontend {
    $saved = Save-ProcessEnvironment @('NEXT_PUBLIC_API_BASE_URL', 'STUDIO_BUILD_TARGET', 'NEXT_TELEMETRY_DISABLED', 'NEXT_PUBLIC_STUDIO_LOCAL_IDENTITY')
    Push-Location (Join-Path $root 'frontend')
    try {
        $env:NEXT_TELEMETRY_DISABLED = '1'
        $env:STUDIO_BUILD_TARGET = if ($Browser) { 'local' } else { 'production' }
        $env:NEXT_PUBLIC_API_BASE_URL = if ($Browser) { 'http://127.0.0.1:18000' } else { 'https://api.example.test' }
        $env:NEXT_PUBLIC_STUDIO_LOCAL_IDENTITY = if ($Browser) { '1' } else { '0' }
        if ($ReuseFrontendInstall) {
            Invoke-Step 'Frontend installed dependency check' $npm @('ls', '--depth=0')
        } else {
            Invoke-Step 'Frontend npm ci' $npm @('ci', '--no-audit', '--no-fund')
        }
        if ($Suite -ne 'Browser') {
            Invoke-Step 'Frontend ESLint' $npm @('run', 'lint')
            Invoke-Step 'Frontend TypeScript' $npm @('run', 'typecheck')
            Invoke-Step 'Frontend unit tests' $npm @('test')
        }
        Invoke-Step 'Frontend production build' $npm @('run', 'build')
    } finally {
        Pop-Location
        Restore-ProcessEnvironment $saved
    }
}

function Test-Backend {
    $image = 'automl-studio-backend:test'
    Invoke-Step 'Backend test image' 'docker' @('build', '--target', 'test', '-t', $image, $env:STUDIO_BACKEND_BUILD_CONTEXT)
    Invoke-Step 'Backend Ruff lint' 'docker' @('run', '--rm', '--entrypoint', 'ruff', $image, 'check', '--no-cache', 'app', 'tests', 'alembic')
    Invoke-Step 'Backend Ruff format' 'docker' @('run', '--rm', '--entrypoint', 'ruff', $image, 'format', '--check', '--no-cache', 'app', 'tests', 'alembic')
    Invoke-Step 'Backend unit tests' 'docker' @('run', '--rm', $image)
    Invoke-Step 'Backend test dependency consistency' 'docker' @('run', '--rm', '--entrypoint', 'python', $image, '-m', 'pip', '--no-cache-dir', 'check')
}

function Test-Postgres {
    $keys = @('POSTGRES_DB', 'POSTGRES_PASSWORD', 'STUDIO_MIGRATION_PASSWORD', 'STUDIO_RUNTIME_PASSWORD', 'STUDIO_LOCAL_IDENTITY_SECRET')
    $saved = Save-ProcessEnvironment ($keys + @('STUDIO_SMOKE_ENV_FILE', 'STUDIO_SMOKE_PROJECT'))
    $testEnv = [IO.Path]::GetTempFileName()
    $nonce = [Guid]::NewGuid().ToString('N').Substring(0, 12)
    $project = "automl-studio-test-$nonce"
    $base = @('compose', '--env-file', $testEnv, '-p', $project, '-f', 'compose.yaml')
    $compose = $base + @('-f', 'compose.test.yaml')
    $started = $false
    try {
        foreach ($key in $keys) { Remove-Item -LiteralPath "Env:$key" -ErrorAction SilentlyContinue }
        $lines = @("POSTGRES_DB=automl_studio_test_$nonce")
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try {
            foreach ($key in $keys[1..4]) {
                $bytes = New-Object byte[] 24
                $rng.GetBytes($bytes)
                $lines += "$key=$([BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant())"
                [Array]::Clear($bytes, 0, $bytes.Length)
            }
        } finally { $rng.Dispose() }
        [IO.File]::WriteAllLines($testEnv, $lines)
        Invoke-Step 'Development Compose validation' 'docker' ($base + @('config', '--quiet'))
        Invoke-Step 'Test Compose validation' 'docker' ($compose + @('config', '--quiet'))
        $started = $true
        Invoke-Step 'Disposable PostgreSQL startup' 'docker' ($compose + @('up', '-d', '--wait', '--wait-timeout', '60', 'postgres'))
        $postgres = docker @compose ps -q postgres
        if ($LASTEXITCODE -ne 0 -or -not $postgres) { throw 'Disposable PostgreSQL container was not found.' }
        $mountJson = docker inspect --format '{{json .Mounts}}' $postgres
        if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the disposable database mount.' }
        $mounts = ConvertFrom-Json -InputObject $mountJson
        $mount = @($mounts | Where-Object { $_.Destination -eq '/var/lib/postgresql/data' })
        if ($mount.Count -ne 1 -or $mount[0].Type -ne 'tmpfs') { throw 'Test PostgreSQL must use tmpfs.' }
        if ($Suite -ne 'Browser') {
            $postgresArgs = $compose + @('run', '--rm', '--build', 'tests')
            if ($PostgresTestFilter) {
                $postgresArgs += @('python', '-m', 'pytest', '-m', 'postgres', '-p', 'no:cacheprovider', '-k', $PostgresTestFilter, '--tb=short', '--show-capture=no')
            }
            Invoke-Step 'PostgreSQL integration and migration checks' 'docker' $postgresArgs
        }

        if ($Browser) {
            Invoke-Step 'Smoke runtime image and migration' 'docker' ($compose + @('run', '--rm', '--build', 'migrate'))
            Invoke-Step 'Smoke API and worker startup' 'docker' ($compose + @('up', '-d', '--wait', '--wait-timeout', '60', 'api', 'worker'))
            $api = docker @compose ps -q api
            if ($LASTEXITCODE -ne 0 -or -not $api) { throw 'Disposable API container was not found.' }
            $worker = docker @compose ps -q worker
            if ($LASTEXITCODE -ne 0 -or -not $worker) { throw 'Disposable worker container was not found.' }
            Invoke-Step 'Idle container sample' 'docker' @('stats', '--no-stream', '--format', '{{.Name}} {{.MemUsage}} CPU={{.CPUPerc}}', $postgres, $api, $worker)
            $env:STUDIO_SMOKE_PROJECT = $project
            $env:STUDIO_SMOKE_ENV_FILE = $testEnv
            Push-Location (Join-Path $root 'frontend')
            try {
                $browserArgs = @('run', 'test:smoke')
                if ($BrowserTestFilter) { $browserArgs += @('--', '--grep', $BrowserTestFilter) }
                Invoke-Step 'Chrome browser smoke' $npm $browserArgs
            } finally { Pop-Location }
            # Resuming PostgreSQL can restore SQL before the container health check updates.
            $recoveryTimer = [Diagnostics.Stopwatch]::StartNew()
            do {
                $health = docker inspect --format '{{.State.Health.Status}}' $postgres
                if ($LASTEXITCODE -ne 0) { throw 'Could not inspect PostgreSQL after recovery.' }
                if ($health -eq 'healthy') { break }
                Start-Sleep -Seconds 1
            } while ($recoveryTimer.Elapsed.TotalSeconds -lt 30)
            if ($health -ne 'healthy') { throw 'PostgreSQL container health did not recover within 30 seconds.' }
            Write-Host ('PostgreSQL container health confirmed in {0:N2}s' -f $recoveryTimer.Elapsed.TotalSeconds)
            Invoke-Step 'Smoke schema after recovery' 'docker' ($compose + @('run', '--rm', 'migrate', 'python', '-m', 'alembic', 'current', '--check-heads'))
        }
    } finally {
        try {
            if ($started) { Invoke-Step 'Disposable stack cleanup' 'docker' ($compose + @('down', '--volumes')) }
        } finally {
            Remove-Item -LiteralPath $testEnv
            Restore-ProcessEnvironment $saved
        }
    }
}

Push-Location $root
$previousContext = [Environment]::GetEnvironmentVariable('STUDIO_BACKEND_BUILD_CONTEXT')
$temporaryContext = $null
try {
    if ($Suite -in 'All', 'Backend', 'Postgres', 'Browser') {
        $temporaryContext = New-StudioBackendContext $root
        $env:STUDIO_BACKEND_BUILD_CONTEXT = $temporaryContext
    }
    if ($Suite -in 'All', 'Frontend', 'Browser') { Test-RepositoryHygiene; Test-Frontend }
    if ($Suite -in 'All', 'Backend') { Test-Backend }
    if ($Suite -in 'All', 'Postgres', 'Browser') { Test-Postgres }
} finally {
    if ($null -eq $previousContext) { Remove-Item Env:STUDIO_BACKEND_BUILD_CONTEXT -ErrorAction SilentlyContinue }
    else { $env:STUDIO_BACKEND_BUILD_CONTEXT = $previousContext }
    Remove-StudioBackendContext $temporaryContext
    Pop-Location
    Write-Host ('Verification elapsed {0:N2}s' -f $overall.Elapsed.TotalSeconds)
}
