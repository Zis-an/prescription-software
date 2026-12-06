#Requires -Version 5.1
<#
.SYNOPSIS
  Bring up the client-safe starter panels (doctor / admin / assistant + desktop).

.NOTES
  Use only on branch `client-demo` (or when Kawsar asks for a client visit).
  Does NOT open the full product UIs.
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Start-RepoJob([string]$Title, [string]$WorkDir, [string]$Command) {
  Start-Process -FilePath "powershell.exe" -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$WorkDir'; Write-Host '== $Title ==' -ForegroundColor Cyan; $Command"
  ) | Out-Null
}

$branch = (git -C $root rev-parse --abbrev-ref HEAD 2>$null)
if ($branch -and $branch -ne "client-demo") {
  Write-Warning "Current branch is '$branch' (expected client-demo). Continuing anyway."
}

Write-Host "Starting client-demo live surfaces..." -ForegroundColor Green

# API helps doctor medicine search; admin/assistant starters are static shells.
Start-RepoJob "API :3001" (Join-Path $root "apps\api") "npm run start:dev"
Start-Sleep -Seconds 2
Start-RepoJob "Doctor starter :5177" (Join-Path $root "apps\web-doctor") "npm run dev"
Start-RepoJob "Admin starter :5173" (Join-Path $root "apps\web-admin") "npm run dev"
Start-RepoJob "Assistant starter :5174" (Join-Path $root "apps\web-assistant") "npm run dev"

Start-Sleep -Seconds 5
Set-Location (Join-Path $root "apps\desktop")
npm run build:main
$env:CLINICAL_OS_DOCTOR_UI = "vite"
$env:CLINICAL_OS_ENTRY = "starter"
$env:CLINICAL_OS_URL = "http://127.0.0.1:5177/#/starter"
npm run start:starter

Write-Host @"

Client demo windows:
  Doctor desktop  → Electron (starter) / http://127.0.0.1:5177/
  Super Admin     → http://127.0.0.1:5173/
  Assistant       → http://127.0.0.1:5174/

"@ -ForegroundColor Yellow
