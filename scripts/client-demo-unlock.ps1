#Requires -Version 5.1
<#
.SYNOPSIS
  Progressive unlock for client visits (Parts A–F from docs/CLIENT_DELIVERY_DEC31.md).

.PARAMETER Parts
  Comma-separated: A (doctor starter), B (admin pharma), C (doctor bind/workbench),
  D (assistant queue), E (prescribe/print = same as C full), F (admin users/chambers),
  G (3D anatomy via doctor Library — same doctor client as C/E).

.EXAMPLE
  powershell -File scripts/client-demo-unlock.ps1 -Parts A
  powershell -File scripts/client-demo-unlock.ps1 -Parts B,D,C
  powershell -File scripts/client-demo-unlock.ps1 -Parts A,B,C,D,E,F,G
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Parts
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$wanted = @{}
foreach ($p in ($Parts -split "[,\s]+")) {
  $k = $p.Trim().ToUpperInvariant()
  if ($k) { $wanted[$k] = $true }
}

function Start-RepoJob([string]$Title, [string]$WorkDir, [string]$Command) {
  Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList @(
    "-NoExit",
    "-Command",
    "Set-Location '$WorkDir'; Write-Host '== $Title ==' -ForegroundColor Cyan; $Command"
  ) | Out-Null
}

$branch = (git -C $root rev-parse --abbrev-ref HEAD 2>$null)
if ($branch -and $branch -ne "client-demo") {
  Write-Warning "Current branch is '$branch' (expected client-demo). Continuing anyway."
}

Write-Host "Client unlock parts: $($wanted.Keys -join ', ')" -ForegroundColor Green

$needApi = $wanted.ContainsKey("B") -or $wanted.ContainsKey("C") -or $wanted.ContainsKey("D") -or $wanted.ContainsKey("E") -or $wanted.ContainsKey("F") -or $wanted.ContainsKey("G")
if ($needApi) {
  Start-RepoJob "API :3001" (Join-Path $root "apps\api") "npm run start:dev"
  Start-Sleep -Seconds 2
}

if ($wanted.ContainsKey("A") -and -not ($wanted.ContainsKey("C") -or $wanted.ContainsKey("E"))) {
  Start-RepoJob "Doctor starter :5177" (Join-Path $root "apps\web-doctor") "npm run dev"
  Start-Sleep -Seconds 4
  Set-Location (Join-Path $root "apps\desktop")
  npm run build:main
  $env:CLINICAL_OS_DOCTOR_UI = "vite"
  $env:CLINICAL_OS_ENTRY = "starter"
  $env:CLINICAL_OS_URL = "http://127.0.0.1:5177/#/starter"
  Start-RepoJob "Desktop starter" (Join-Path $root "apps\desktop") "npm run start:starter"
}

if ($wanted.ContainsKey("C") -or $wanted.ContainsKey("E") -or $wanted.ContainsKey("G")) {
  Start-RepoJob "Doctor client :5177" (Join-Path $root "apps\web-doctor") "npm run dev:client"
  Start-Sleep -Seconds 4
  Set-Location (Join-Path $root "apps\desktop")
  npm run build:main
  $env:CLINICAL_OS_DOCTOR_UI = "vite"
  $env:CLINICAL_OS_ENTRY = if ($wanted.ContainsKey("G") -and -not ($wanted.ContainsKey("C") -or $wanted.ContainsKey("E"))) { "library" } else { "workbench" }
  $env:CLINICAL_OS_URL = if ($env:CLINICAL_OS_ENTRY -eq "library") { "http://127.0.0.1:5177/#/library" } else { "http://127.0.0.1:5177/#/workbench" }
  Start-RepoJob "Desktop doctor client" (Join-Path $root "apps\desktop") "npm run start:doctor-vite"
}

if ($wanted.ContainsKey("B") -or $wanted.ContainsKey("F")) {
  Start-RepoJob "Admin client :5173" (Join-Path $root "apps\web-admin") "npm run dev:client"
}

if ($wanted.ContainsKey("D")) {
  Start-RepoJob "Assistant client :5174" (Join-Path $root "apps\web-assistant") "npm run dev:client"
}

Write-Host @"

URLs (unlocked)
---------------
$(if ($wanted.ContainsKey("A") -and -not ($wanted.ContainsKey("C") -or $wanted.ContainsKey("E"))) { "  Doctor starter   http://127.0.0.1:5177/#/starter" } else { "" })
$(if ($wanted.ContainsKey("C") -or $wanted.ContainsKey("E")) { "  Doctor workbench http://127.0.0.1:5177/#/workbench" } else { "" })
$(if ($wanted.ContainsKey("B") -or $wanted.ContainsKey("F")) { "  Admin client     http://127.0.0.1:5173/client.html" } else { "" })
$(if ($wanted.ContainsKey("D")) { "  Assistant desk   http://127.0.0.1:5174/client.html" } else { "" })

Seeded bind demo: Dr Ayesha = Square; Dr Imran = unbound.
See docs/CLIENT_DELIVERY_DEC31.md and docs/DEMO_PHARMA_BIND.md

"@ -ForegroundColor Yellow
