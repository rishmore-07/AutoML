[CmdletBinding()]
param(
    [ValidateSet('Start', 'Stop', 'Status', 'Migrate')]
    [string]$Action = 'Start'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'backend-context.ps1')
if (-not $env:LOCALAPPDATA) { throw 'Set LOCALAPPDATA to your Windows local application data folder.' }
$dbEnv = Join-Path $env:LOCALAPPDATA 'AutoMLStudio/database.env'
if (-not (Test-Path -LiteralPath $dbEnv -PathType Leaf)) {
    throw 'Local database credentials are missing. Follow the first-time setup in backend/README.md.'
}

foreach ($name in 'POSTGRES_DB', 'POSTGRES_PASSWORD', 'STUDIO_MIGRATION_PASSWORD', 'STUDIO_RUNTIME_PASSWORD') {
    if (Test-Path -LiteralPath "Env:$name") {
        throw "Remove $name from this process environment so Compose uses the external database file."
    }
}

function Invoke-DevelopmentCompose {
    docker compose --env-file $dbEnv -p automl-studio -f (Join-Path $root 'compose.yaml') @args
    if ($LASTEXITCODE -ne 0) { throw "Compose $($args[0]) failed with exit $LASTEXITCODE." }
}

function Test-DevelopmentApi {
    foreach ($route in 'health', 'ready') {
        curl.exe --noproxy '*' --ipv4 --fail --silent --show-error --max-time 5 "http://127.0.0.1:8000/$route"
        if ($LASTEXITCODE -ne 0) { throw "API /$route failed. Check the API and PostgreSQL logs." }
        Write-Host ''
    }
}

$previousContext = [Environment]::GetEnvironmentVariable('STUDIO_BACKEND_BUILD_CONTEXT')
$temporaryContext = $null
try {
if ($Action -in 'Start','Migrate') {
    $temporaryContext = New-StudioBackendContext $root
    $env:STUDIO_BACKEND_BUILD_CONTEXT = $temporaryContext
}
switch ($Action) {
    'Start' {
        Invoke-DevelopmentCompose config --quiet
        Invoke-DevelopmentCompose build api
        Invoke-DevelopmentCompose up -d --wait --wait-timeout 60 postgres
        Invoke-DevelopmentCompose run --rm migrate
        Invoke-DevelopmentCompose up -d --wait --wait-timeout 60 api worker
        Test-DevelopmentApi
        Write-Host 'In another terminal, run npm.cmd ci and npm.cmd run dev -- --port 3000 from frontend/.'
    }
    'Stop' { Invoke-DevelopmentCompose stop }
    'Status' {
        Invoke-DevelopmentCompose ps
        Test-DevelopmentApi
    }
    'Migrate' {
        Invoke-DevelopmentCompose run --rm --build migrate
        Invoke-DevelopmentCompose run --rm migrate python -m alembic current
    }
}
} finally {
    if ($null -eq $previousContext) { Remove-Item Env:STUDIO_BACKEND_BUILD_CONTEXT -ErrorAction SilentlyContinue }
    else { $env:STUDIO_BACKEND_BUILD_CONTEXT = $previousContext }
    Remove-StudioBackendContext $temporaryContext
}
