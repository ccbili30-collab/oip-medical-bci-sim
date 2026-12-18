# One-click launcher for the Open Industry Project Medical & BCI Digital Twin Suite
# Starts:
#   1. Open Industry Project 3D Simulator & Editor (http://127.0.0.1:5173/app/)
#   2. Zero-Dependency WebSocket-MQTT 3.1.1 BCI Broker (ws://127.0.0.1:9001)
#   3. NeuroTwin BCI & Neuro-Rehab Clinical Cockpit (http://127.0.0.1:5178/)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $RepoRoot

Write-Host "Starting Open Industry Project Medical & BCI Digital Twin Suite..." -ForegroundColor Cyan

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$RepoRoot'; npx vite --host 127.0.0.1 --port 5173"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$RepoRoot'; node medical-sim/cockpit/server.mjs"

Start-Sleep -Seconds 3
Write-Host ""
Write-Host "  OIP 3D Editor:            http://127.0.0.1:5173/app/" -ForegroundColor Green
Write-Host "  NeuroTwin BCI Cockpit:    http://127.0.0.1:5178/" -ForegroundColor Green
Write-Host "  MQTT-over-WS BCI Broker:  ws://127.0.0.1:9001" -ForegroundColor Yellow
Write-Host ""
Start-Process "http://127.0.0.1:5178/"
