#Requires -Version 5.1
<#
.SYNOPSIS
  Smoke-test the API-hosted desktop update feed without building Electron.
#>
param(
  [string]$ApiUrl = "http://127.0.0.1:3001"
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$feedDir = Join-Path $repo "apps\api\uploads\desktop-updates"
$base = $ApiUrl.TrimEnd("/")

New-Item -ItemType Directory -Force -Path $feedDir | Out-Null

$exeName = "ClinicalOS-Setup-0.1.0.exe"
$exePath = Join-Path $feedDir $exeName
$ymlPath = Join-Path $feedDir "latest.yml"

# Tiny fake installer + electron-updater-shaped latest.yml
[IO.File]::WriteAllBytes($exePath, [Text.Encoding]::UTF8.GetBytes("clinical-os-smoke-installer"))
$sha = [Convert]::ToBase64String([Security.Cryptography.SHA512]::Create().ComputeHash([IO.File]::ReadAllBytes($exePath)))
$yml = @"
version: 0.1.0
files:
  - url: $exeName
    sha512: $sha
    size: $((Get-Item $exePath).Length)
path: $exeName
sha512: $sha
releaseDate: '$((Get-Date).ToUniversalTime().ToString("o"))'
"@
# UTF-8 without BOM — electron-updater / YAML parsers dislike BOM on version:
[IO.File]::WriteAllText($ymlPath, $yml, [Text.UTF8Encoding]::new($false))

Write-Host "Wrote smoke artifacts → $feedDir"

$health = Invoke-RestMethod -Uri "$base/health" -TimeoutSec 5
Write-Host "health: $($health | ConvertTo-Json -Compress)"

$feed = Invoke-RestMethod -Uri "$base/releases/feed-status" -TimeoutSec 5
Write-Host "feed-status: $($feed | ConvertTo-Json -Compress)"
if (-not $feed.hasLatestYml) { throw "hasLatestYml=false" }
if ($feed.PSObject.Properties.Name -contains "root") { throw "feed-status leaked disk root" }
if ($feed.latestYmlVersion -ne "0.1.0") { throw "expected version 0.1.0, got $($feed.latestYmlVersion)" }

# Prefer curl.exe — Invoke-WebRequest can fail in non-interactive agent shells.
function Get-FeedBytes([string]$Url) {
  if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    $tmp = [IO.Path]::GetTempFileName()
    & curl.exe -fsSL -o $tmp $Url
    if ($LASTEXITCODE -ne 0) { throw "curl failed for $Url (exit $LASTEXITCODE)" }
    $bytes = [IO.File]::ReadAllBytes($tmp)
    Remove-Item -Force $tmp -ErrorAction SilentlyContinue
    return $bytes
  }
  $wc = New-Object System.Net.WebClient
  try { return $wc.DownloadData($Url) }
  finally { $wc.Dispose() }
}

$ymlBytes = Get-FeedBytes "$base/updates/desktop/latest.yml"
$ymlText = [Text.Encoding]::UTF8.GetString($ymlBytes)
if ($ymlText -notmatch "version:\s*0\.1\.0") { throw "latest.yml content missing version" }
Write-Host "GET /updates/desktop/latest.yml OK ($($ymlBytes.Length) bytes)"

$exeBytes = Get-FeedBytes "$base/updates/desktop/$exeName"
if ($exeBytes.Length -lt 1) { throw "exe empty" }
Write-Host "GET /updates/desktop/$exeName OK ($($exeBytes.Length) bytes)"

$latest = Invoke-RestMethod -Uri "$base/releases/latest?platform=win" -TimeoutSec 5
Write-Host "releases/latest: available=$($latest.available) feedReady=$($latest.feedReady)"

Write-Host ""
Write-Host "SMOKE PASS — update feed is serving correctly at $base/updates/desktop"
