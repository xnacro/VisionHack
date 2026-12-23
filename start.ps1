param(
    [ValidateRange(1, 65535)][int]$Port = 5173,
    [switch]$BuildOnly
)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (!$BuildOnly) {
        $library = $null
        try {
            $library = Invoke-RestMethod "http://localhost:$Port/api/library" -TimeoutSec 3
        } catch { $library = $null }
        if ($library.demo -and $library.options -and $null -ne $library.voice) {
            Write-Host "Caralays is running at http://localhost:$Port"
            return
        }
    }
    if (!(Test-Path client/node_modules)) {
        npm.cmd --prefix client ci
        if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    }
    npm.cmd --prefix client run build
    if ($LASTEXITCODE) { throw 'Client build failed' }
    $python = if (Test-Path .venv/Scripts/python.exe) { '.venv/Scripts/python.exe' } else { 'python' }
    & $python -c "from server.main import app; print(app.title, 'ready')"
    if ($LASTEXITCODE) { throw 'Install the Python dependencies in requirements.txt first.' }
    if (!$BuildOnly) {
        & $python -m uvicorn server.main:app --host 127.0.0.1 --port $Port
        if ($LASTEXITCODE) { throw 'Local server exited with an error' }
    }
} finally {
    Pop-Location
}
