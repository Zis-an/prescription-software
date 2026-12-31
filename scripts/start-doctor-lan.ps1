# Serve the doctor web panel to other PCs on this network, over HTTPS so the microphone works.
#   powershell -File scripts/start-doctor-lan.ps1
# Then open https://<this-pc-ip>:5178/ on the other PC and accept the certificate warning.
param(
  [int]$Port = 5178
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Web = Join-Path $Root "apps\web-doctor"
$Lan = Join-Path $Web ".lan"
$Key = Join-Path $Lan "key.pem"
$Cert = Join-Path $Lan "cert.pem"

$ip = (Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -like "192.168.*" -or $_.IPAddress -like "10.*" -or $_.IPAddress -like "172.1[6-9].*" -or $_.IPAddress -like "172.2[0-9].*" -or $_.IPAddress -like "172.3[0-1].*" } |
  Where-Object { $_.InterfaceAlias -notlike "*WSL*" -and $_.InterfaceAlias -notlike "*Hyper-V*" -and $_.InterfaceAlias -notlike "*Default Switch*" } |
  Select-Object -First 1).IPAddress
if (-not $ip) { throw "No LAN IPv4 address found." }

New-Item -ItemType Directory -Force -Path $Lan | Out-Null
$needCert = -not ((Test-Path $Key) -and (Test-Path $Cert))
if (-not $needCert) {
  $text = & openssl x509 -in $Cert -noout -text 2>$null
  if ($text -notmatch [regex]::Escape($ip)) { $needCert = $true }
}
if ($needCert) {
  $cnf = Join-Path $Lan "openssl.cnf"
  @"
[req]
distinguished_name = dn
x509_extensions = v3
prompt = no
[dn]
CN = Clinical OS doctor LAN
[v3]
subjectAltName = IP:$ip,IP:127.0.0.1,DNS:localhost
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
"@ | Set-Content -Path $cnf -Encoding ascii
  & openssl req -x509 -newkey rsa:2048 -sha256 -days 825 -nodes -keyout $Key -out $Cert -config $cnf
  if ($LASTEXITCODE -ne 0) { throw "Could not make the LAN certificate. OpenSSL is required." }
}

$rule = "Clinical OS doctor LAN $Port"
$Netsh = Join-Path $env:SystemRoot "System32\netsh.exe"
$existing = & $Netsh advfirewall firewall show rule name="$rule" 2>$null
if ($LASTEXITCODE -ne 0 -or -not ("$existing" -match [regex]::Escape($rule))) {
  & $Netsh advfirewall firewall add rule name="$rule" dir=in action=allow protocol=TCP localport=$Port | Out-Null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Firewall rule was not added. On this PC, allow inbound TCP $Port, then open the address below."
  }
}

Write-Host "Doctor panel for other PCs: https://${ip}:$Port/"
Write-Host "Accept the certificate warning once. The microphone needs that HTTPS address."
$env:COS_LAN = "1"
$env:COS_LAN_PORT = "$Port"
Set-Location $Web
node node_modules/vite/bin/vite.js --host 0.0.0.0 --port $Port --strictPort
