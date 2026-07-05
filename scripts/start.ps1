Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot

Write-Host "Building frontend..."
Set-Location "$projectRoot\frontend"
$env:NODE_OPTIONS = "--use-system-ca"
npm run build
Remove-Item Env:NODE_OPTIONS -ErrorAction SilentlyContinue

Write-Host "Starting project stack..."
Set-Location $projectRoot

docker compose up --build -d

Write-Host ""
Write-Host "Backend should be available at: http://localhost:8000"
Write-Host "Health check: http://localhost:8000/health"
