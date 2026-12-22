[CmdletBinding()]
param([switch]$Quick, [switch]$Advanced)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'backend-context.ps1')
$temporaryContext = New-StudioBackendContext $root
$previousContext = [Environment]::GetEnvironmentVariable('STUDIO_BACKEND_BUILD_CONTEXT')
$env:STUDIO_BACKEND_BUILD_CONTEXT = $temporaryContext
$nonce = [Guid]::NewGuid().ToString('N').Substring(0,12)
$project = "automl-studio-test-benchmark-$nonce"
$envFile = [IO.Path]::GetTempFileName()
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$keys = @('POSTGRES_PASSWORD','STUDIO_MIGRATION_PASSWORD','STUDIO_RUNTIME_PASSWORD','STUDIO_LOCAL_IDENTITY_SECRET')
$saved = @{}
foreach ($key in ($keys + @('POSTGRES_DB'))) {
    $saved[$key]=[Environment]::GetEnvironmentVariable($key)
    Remove-Item -LiteralPath "Env:$key" -ErrorAction SilentlyContinue
}
$lines = @("POSTGRES_DB=automl_studio_test_$nonce")
try {
    foreach ($key in $keys) {
        $bytes=New-Object byte[] 24
        $rng.GetBytes($bytes)
        $lines += "$key=$([BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant())"
        [Array]::Clear($bytes,0,$bytes.Length)
    }
} finally { $rng.Dispose() }
[IO.File]::WriteAllLines($envFile,$lines)
$compose=@('compose','--env-file',$envFile,'-p',$project,'-f','compose.yaml','-f','compose.test.yaml','-f','compose.benchmark.yaml')
function Invoke-BenchmarkCompose {
    docker @compose @args
    if($LASTEXITCODE -ne 0){throw "Benchmark Compose operation failed ($LASTEXITCODE)."}
}
Push-Location $root
try {
    Write-Host "Disposable benchmark project $project"
    Invoke-BenchmarkCompose up -d --wait --wait-timeout 60 postgres
    Invoke-BenchmarkCompose run --rm --build migrate
    Invoke-BenchmarkCompose up -d --wait --wait-timeout 60 --scale worker=2 api worker
    docker stats --no-stream --format '{{.Name}} {{.MemUsage}} CPU={{.CPUPerc}}' "${project}-api-1" "${project}-worker-1" "${project}-worker-2" "${project}-postgres-1"
    $benchmarkArgs=@('run','--rm','--build','--entrypoint','python','tests','-m','tests.benchmark_queue')
    if($Quick){$benchmarkArgs += '--quick'}
    if($Advanced){$benchmarkArgs += '--advanced'}
    Invoke-BenchmarkCompose @benchmarkArgs
    foreach ($service in 'api','worker','postgres') {
        Write-Host "$service cgroup peak memory bytes and CPU statistics"
        Invoke-BenchmarkCompose exec -T $service cat /sys/fs/cgroup/memory.peak /sys/fs/cgroup/cpu.stat
    }
    Write-Host "Second worker cgroup peak memory bytes and CPU statistics"
    Invoke-BenchmarkCompose exec -T --index 2 worker cat /sys/fs/cgroup/memory.peak /sys/fs/cgroup/cpu.stat
    Invoke-BenchmarkCompose stop api worker postgres
    Invoke-BenchmarkCompose up -d --wait --wait-timeout 60 postgres
    Invoke-BenchmarkCompose up -d --wait --wait-timeout 60 --scale worker=2 api worker
    $restartArgs=@('run','--rm','--entrypoint','python','tests','-m','tests.benchmark_queue','--check-persisted')
    if($Quick){$restartArgs += '--quick'}
    if($Advanced){$restartArgs += '--advanced'}
    Invoke-BenchmarkCompose @restartArgs
} finally {
    try { Invoke-BenchmarkCompose down --volumes } finally {
        Remove-Item -LiteralPath $envFile -ErrorAction SilentlyContinue
        foreach ($key in $saved.Keys) { [Environment]::SetEnvironmentVariable($key, $saved[$key]) }
        [Environment]::SetEnvironmentVariable('STUDIO_BACKEND_BUILD_CONTEXT',$previousContext)
        Remove-StudioBackendContext $temporaryContext
        Pop-Location
    }
}
