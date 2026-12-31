# Start the Bangla voice service (apps/voice-service) on this PC.
#   powershell -File scripts/start-voice-service.ps1 -Install          # first time: Python packages and models
#   powershell -File scripts/start-voice-service.ps1                   # serve the API on this PC
#   powershell -File scripts/start-voice-service.ps1 -AllowOrigins https://doctor.example.com   # helper for a browser
param(
  [switch]$Install,
  [string]$From = "",
  [int]$Port = 8790,
  [string]$AllowOrigins = ""
)
$ErrorActionPreference = "Stop"
$Dir = Join-Path (Split-Path -Parent $PSScriptRoot) "apps\voice-service"
$Py = Join-Path $Dir ".venv\Scripts\python.exe"
$env:PYTHONIOENCODING = "utf-8"

if ($Install) {
  if (-not (Test-Path $Py)) {
    if (Get-Command py -ErrorAction SilentlyContinue) { & py -3.12 -m venv (Join-Path $Dir ".venv") }
    else { & python -m venv (Join-Path $Dir ".venv") }
    if ($LASTEXITCODE -ne 0) { throw "Python 3.12 is needed for the voice service." }
  }
  & $Py -m pip install -r (Join-Path $Dir "requirements.txt")
  if ($LASTEXITCODE -ne 0) { throw "pip install failed" }
  $setup = @((Join-Path $Dir "setup_models.py"))
  if ($From) { $setup += @("--from", $From) }
  & $Py @setup
  if ($LASTEXITCODE -ne 0) { throw "model setup failed" }
}
if (-not (Test-Path $Py)) { throw "Run once with -Install first." }

$env:VOICE_PORT = "$Port"
if ($AllowOrigins) { $env:VOICE_ALLOWED_ORIGINS = $AllowOrigins }
& $Py (Join-Path $Dir "server.py")
exit $LASTEXITCODE
