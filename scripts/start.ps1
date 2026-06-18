Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot

Write-Host "Starting project stack..."
Set-Location $projectRoot

docker compose up --build -d

Write-Host ""
Write-Host "Backend should be available at: http://localhost:8000"
Write-Host "Health check: http://localhost:8000/health"
