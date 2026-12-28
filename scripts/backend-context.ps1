# BuildKit can reject OneDrive reparse points even when the source is locally readable.
# Materialize only the allowed backend source and lock files in an isolated temporary directory.
function New-StudioBackendContext([string]$Repository) {
    $source = (Resolve-Path -LiteralPath (Join-Path $Repository 'backend')).Path
    $target = Join-Path ([IO.Path]::GetTempPath()) ("studio-backend-" + [Guid]::NewGuid().ToString('N'))
    [IO.Directory]::CreateDirectory($target) | Out-Null
    try {
        foreach ($name in 'Dockerfile','.dockerignore','requirements.txt','requirements-dev.txt','requirements-build.txt','requirements-agent.txt','pyproject.toml','alembic.ini') {
            [IO.File]::WriteAllBytes((Join-Path $target $name), [IO.File]::ReadAllBytes((Join-Path $source $name)))
        }
        foreach ($package in 'app','tests','alembic') {
            $directory = Join-Path $source $package
            foreach ($file in (Get-ChildItem -LiteralPath $directory -File -Recurse | Where-Object { $_.Extension -in '.py','.mako' })) {
                $relative = $file.FullName.Substring($source.Length + 1)
                $destination = Join-Path $target $relative
                [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination)) | Out-Null
                [IO.File]::WriteAllBytes($destination, [IO.File]::ReadAllBytes($file.FullName))
            }
        }
        return $target
    } catch {
        Remove-StudioBackendContext $target
        throw
    }
}

function Remove-StudioBackendContext([string]$Directory) {
    if (-not $Directory) { return }
    $resolved = [IO.Path]::GetFullPath($Directory)
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
    if ([IO.Path]::GetDirectoryName($resolved) -ne $temp -or [IO.Path]::GetFileName($resolved) -notmatch '^studio-backend-[a-f0-9]{32}$') {
        throw 'Refusing to remove an unexpected build context.'
    }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
