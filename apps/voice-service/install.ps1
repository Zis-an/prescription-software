# Installs the Bangla voice assistant's models for the Clinical OS desktop app on this PC (about 7 GB).
# Needs Python 3.12 and Ollama. Run once:  powershell -ExecutionPolicy Bypass -File install.ps1
param([string]$From = "", [string]$Target = (Join-Path $env:LOCALAPPDATA "ClinicalOS\voice"))
$ErrorActionPreference = "Stop"
$Here = $PSScriptRoot
$Py = Join-Path $Target ".venv\Scripts\python.exe"
New-Item -ItemType Directory -Force -Path $Target | Out-Null
$env:PYTHONIOENCODING = "utf-8"
$env:PYTHONDONTWRITEBYTECODE = "1"
$env:VOICE_MODELS_DIR = Join-Path $Target "models"
$bundled = Join-Path (Split-Path -Parent $Here) "runtime\ollama\ollama.exe"
if (-not $env:VOICE_OLLAMA_EXE -and (Test-Path $bundled)) { $env:VOICE_OLLAMA_EXE = $bundled }

if (-not (Test-Path $Py)) {
  if (Get-Command py -ErrorAction SilentlyContinue) { & py -3.12 -m venv (Join-Path $Target ".venv") }
  else { & python -m venv (Join-Path $Target ".venv") }
  if ($LASTEXITCODE -ne 0) { throw "Python 3.12 is needed." }
}
& $Py -m pip install -r (Join-Path $Here "requirements.txt")
if ($LASTEXITCODE -ne 0) { throw "pip install failed" }
$setup = @((Join-Path $Here "setup_models.py"))
if ($From) { $setup += @("--from", $From) }
& $Py @setup
if ($LASTEXITCODE -ne 0) { throw "model setup failed" }
Write-Host "Done. Restart Clinical OS to use the voice assistant on this PC."
