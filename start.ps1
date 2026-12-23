param(
    [ValidateRange(1, 65535)][int]$Port = 8721,
    [switch]$BuildOnly
)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (!(Test-Path client/node_modules)) {
        npm.cmd --prefix client ci
        if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    }
    npm.cmd --prefix client run build
    if ($LASTEXITCODE) { throw 'Client build failed' }
    python -c "from server.main import app; print(app.title, 'ready')"
    if ($LASTEXITCODE) { throw 'API startup check failed. Install server/requirements.txt.' }
    if (!$BuildOnly) {
        python -m uvicorn server.main:app --host 127.0.0.1 --port $Port
        if ($LASTEXITCODE) { throw 'Local server exited with an error' }
    }
} finally {
    Pop-Location
}
