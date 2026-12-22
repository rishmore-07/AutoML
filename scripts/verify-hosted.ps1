[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$EnvironmentFile,
    [switch]$Probe
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$envFile=(Resolve-Path -LiteralPath $EnvironmentFile).Path
$compose=@('compose','--env-file',$envFile,'-f',(Join-Path $root 'compose.hosted.yaml'))
function Invoke-HostedCompose {
    docker @compose @args
    if($LASTEXITCODE -ne 0){throw "Hosted configuration or probe failed ($LASTEXITCODE)."}
}
Invoke-HostedCompose config --quiet
Write-Host 'Hosted Compose configuration is valid.'
if ($Probe) {
    # For an already approved and running private deployment; no service creation.
    Invoke-HostedCompose ps
    Invoke-HostedCompose exec -T api python -c "from urllib.request import urlopen; print(urlopen('http://127.0.0.1:8000/health',timeout=5).status); print(urlopen('http://127.0.0.1:8000/ready',timeout=5).status)"
    Invoke-HostedCompose exec -T worker python -m app.training.diagnostics
}
