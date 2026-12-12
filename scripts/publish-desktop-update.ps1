#Requires -Version 5.1
<#
.SYNOPSIS
  Build the Windows desktop installer and publish it to the API-hosted update feed.

.DESCRIPTION
  1) Optionally bumps apps/desktop package.json version
  2) Runs npm run dist:win
  3) Copies latest.yml + ClinicalOS-Setup-*.exe (+ blockmap) to
     apps/api/uploads/desktop-updates/  (served at GET /updates/desktop)
  4) Optionally registers the release via POST /releases/register-feed

  Packaged doctor apps check that feed on launch / Help → Check for updates.

.PARAMETER Version
  New semver for apps/desktop (e.g. 0.1.1). If omitted, keeps current version.

.PARAMETER SkipBuild
  Only copy existing apps/desktop/release artifacts into the feed folder.

.PARAMETER ApiUrl
  API base for register-feed (default http://127.0.0.1:3001).

.PARAMETER Token
  SUPER_ADMIN JWT. If omitted, registration is skipped (files still copied).

.PARAMETER ReleaseNotes
  Notes stored on DesktopRelease.

.EXAMPLE
  powershell -File scripts/publish-desktop-update.ps1 -Version 0.1.1

.EXAMPLE
  powershell -File scripts/publish-desktop-update.ps1 -SkipBuild -Token $env:COS_ADMIN_TOKEN
#>
param(
  [string]$Version = "",
  [switch]$SkipBuild,
  [string]$ApiUrl = "http://127.0.0.1:3001",
  [string]$Token = "",
  [string]$ReleaseNotes = ""
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $repo "apps\desktop"
$pkgPath = Join-Path $desktop "package.json"
$releaseDir = Join-Path $desktop "release"
$feedDir = Join-Path $repo "apps\api\uploads\desktop-updates"

if (-not (Test-Path $pkgPath)) {
  throw "Missing $pkgPath"
}

$pkgRaw = Get-Content $pkgPath -Raw
$pkg = $pkgRaw | ConvertFrom-Json
if ($Version) {
  if ($Version -notmatch '^\d+\.\d+\.\d+') {
    throw "Version must look like 0.1.1 (got: $Version)"
  }
  # Surgical replace — avoid ConvertTo-Json mangling package.json
  if ($pkgRaw -notmatch '"version"\s*:\s*"[^"]+"') {
    throw "Could not find version field in $pkgPath"
  }
  $pkgRaw = [regex]::Replace($pkgRaw, '"version"\s*:\s*"[^"]+"', "`"version`": `"$Version`"", 1)
  # UTF-8 without BOM so JSON stays tooling-friendly
  [IO.File]::WriteAllText($pkgPath, $pkgRaw, [Text.UTF8Encoding]::new($false))
  $pkg.version = $Version
  Write-Host "Bumped desktop version → $Version"
} else {
  Write-Host "Using desktop version $($pkg.version)"
}

if (-not $SkipBuild) {
  Push-Location $desktop
  try {
    if (-not (Test-Path (Join-Path $desktop "node_modules"))) {
      npm ci
    }
    npm run dist:win
  } finally {
    Pop-Location
  }
}

if (-not (Test-Path $releaseDir)) {
  throw "No release output at $releaseDir — run without -SkipBuild first"
}

$yml = Join-Path $releaseDir "latest.yml"
$exe = Get-ChildItem -Path $releaseDir -Filter "ClinicalOS-Setup-*.exe" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

if (-not (Test-Path $yml)) { throw "Missing $yml" }
if (-not $exe) { throw "Missing ClinicalOS-Setup-*.exe in $releaseDir" }

New-Item -ItemType Directory -Force -Path $feedDir | Out-Null
Copy-Item -Force $yml (Join-Path $feedDir "latest.yml")
Copy-Item -Force $exe.FullName (Join-Path $feedDir $exe.Name)

$blockmaps = Get-ChildItem -Path $releaseDir -Filter "*.blockmap" -ErrorAction SilentlyContinue
foreach ($b in $blockmaps) {
  Copy-Item -Force $b.FullName (Join-Path $feedDir $b.Name)
}

Write-Host ""
Write-Host "Feed files → $feedDir"
Get-ChildItem $feedDir | ForEach-Object { Write-Host "  $($_.Name)" }
$feedUrl = "$($ApiUrl.TrimEnd('/'))/updates/desktop"
Write-Host "Public feed URL: $feedUrl"
Write-Host "Installer URL:   $feedUrl/$($exe.Name)"

if (-not $Token) {
  Write-Host ""
  Write-Host "Skipped API register (pass -Token SUPER_ADMIN JWT to update store DesktopRelease)."
  Write-Host "Or upload via Super Admin → Releases → Publish update feed."
  exit 0
}

$body = @{
  fileName = $exe.Name
  version = $pkg.version
  isLatest = $true
}
if ($ReleaseNotes) { $body.releaseNotes = $ReleaseNotes }

$json = $body | ConvertTo-Json
$uri = "$($ApiUrl.TrimEnd('/'))/releases/register-feed"
Write-Host "Registering $uri ..."
Invoke-RestMethod -Method Post -Uri $uri -Headers @{
  Authorization = "Bearer $Token"
  "Content-Type" = "application/json"
} -Body $json | ConvertTo-Json -Depth 6

Write-Host "Done. Packaged apps will pick this up on next update check / restart."
