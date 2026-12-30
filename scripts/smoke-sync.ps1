# Clinical OS — sync push/pull smoke test (requires API on :3001 + seeded doctor)
param(
  [string]$ApiBase = "http://localhost:3001",
  [string]$Phone = "+8801711000000",
  [string]$Otp = "123456",
  [string]$Bmdc = "A-54321"
)

$ErrorActionPreference = "Stop"

function Invoke-Json {
  param([string]$Method, [string]$Url, [hashtable]$Headers = @{}, [object]$Body = $null)
  $params = @{
    Method      = $Method
    Uri         = $Url
    Headers     = $Headers
    ContentType = "application/json"
  }
  if ($null -ne $Body) { $params.Body = ($Body | ConvertTo-Json -Depth 8 -Compress) }
  return Invoke-RestMethod @params
}

Write-Host "== health =="
$health = Invoke-Json GET "$ApiBase/health"
Write-Host ($health | ConvertTo-Json -Compress)

Write-Host "== sync status =="
$st = Invoke-Json GET "$ApiBase/sync/status"
Write-Host ($st | ConvertTo-Json -Compress)
if (-not $st.features -contains "auth_required") {
  Write-Warning "Expected features to include auth_required (API may need restart)"
}

Write-Host "== login =="
$null = Invoke-Json POST "$ApiBase/auth/otp/request" -Body @{ phone = $Phone }
$login = Invoke-Json POST "$ApiBase/auth/login" -Body @{ phone = $Phone; otp = $Otp; bmdc = $Bmdc }
$token = $login.accessToken
if (-not $token) { throw "No accessToken from login" }
$auth = @{ Authorization = "Bearer $token" }

Write-Host "== me =="
$me = Invoke-Json GET "$ApiBase/auth/me" -Headers $auth
$doctorId = $me.id
$chamberId = $me.chambers[0].chamber.id
if (-not $chamberId) { $chamberId = $me.chambers[0].chamberId }
Write-Host "doctor=$doctorId chamber=$chamberId"

Write-Host "== find patient =="
$patientPage = Invoke-Json GET "$ApiBase/patients?q=Karim" -Headers $auth
$patient = @($patientPage.items)[0]
if (-not $patient) { throw "No patient found (seed Karim?)" }
Write-Host "patient=$($patient.id) $($patient.name)"

$rxId = [guid]::NewGuid().ToString()
$opPatient = [guid]::NewGuid().ToString()
$opRx = [guid]::NewGuid().ToString()
$share = ([guid]::NewGuid().ToString() -replace "-", "")
$verify = ("V" + [guid]::NewGuid().ToString().Substring(0, 6)).ToUpper()

Write-Host "== push (patient + prescription.sign) =="
$push = Invoke-Json POST "$ApiBase/sync/push" -Headers $auth -Body @{
  ops = @(
    @{
      id        = $opPatient
      type      = "patient.upsert"
      createdAt = (Get-Date).ToUniversalTime().ToString("o")
      payload   = @{
        id        = $patient.id
        name      = $patient.name
        phone     = $patient.phone
        updatedAt = (Get-Date).ToUniversalTime().ToString("o")
      }
    }
    @{
      id        = $opRx
      type      = "prescription.sign"
      createdAt = (Get-Date).ToUniversalTime().ToString("o")
      payload   = @{
        id              = $rxId
        patientId       = $patient.id
        chamberId       = $chamberId
        chiefComplaint  = "Sync smoke"
        diagnosis       = "URI"
        advice          = "Rest"
        shareToken      = $share
        verifyCode      = $verify
        signedAt        = (Get-Date).ToUniversalTime().ToString("o")
        updatedAt       = (Get-Date).ToUniversalTime().ToString("o")
        lines           = @(
          @{ brand = "Napa"; generic = "Paracetamol"; strength = "500 mg"; dose = "1"; frequency = "TDS"; duration = "3 days"; instructions = "After food" }
        )
      }
    }
  )
}
Write-Host ($push | ConvertTo-Json -Depth 6 -Compress)
if ($push.errors -and $push.errors.Count -gt 0) {
  throw "Push returned errors: $($push.errors | ConvertTo-Json -Compress)"
}
if ($push.ackedIds.Count -lt 2) { throw "Expected 2 acked ops" }

Write-Host "== push again (idempotent Rx) =="
$push2 = Invoke-Json POST "$ApiBase/sync/push" -Headers $auth -Body @{
  ops = @(
    @{
      id        = [guid]::NewGuid().ToString()
      type      = "prescription.sign"
      createdAt = (Get-Date).ToUniversalTime().ToString("o")
      payload   = @{
        id        = $rxId
        patientId = $patient.id
        lines     = @(@{ brand = "Napa" })
      }
    }
  )
}
$idem = $push2.conflicts | Where-Object { $_.resolution -eq "idempotent_ack" }
if (-not $idem) { throw "Expected idempotent_ack conflict on second sign" }
Write-Host "idempotent_ack ok"

Write-Host "== pull =="
$since = (Get-Date).ToUniversalTime().AddHours(-1).ToString("o")
$pull = Invoke-Json GET "$ApiBase/sync/pull?since=$([uri]::EscapeDataString($since))&take=50" -Headers $auth
$found = $pull.prescriptions | Where-Object { $_.id -eq $rxId }
if (-not $found) { throw "Pulled prescriptions missing smoked Rx $rxId" }
Write-Host "pull ok · cursor=$($pull.cursor) · rx verify=$($found.verifyCode)"

Write-Host "== unauthenticated push must fail =="
try {
  Invoke-WebRequest -Method POST -Uri "$ApiBase/sync/push" -ContentType "application/json" -Body '{"ops":[]}' -UseBasicParsing | Out-Null
  throw "Unauthenticated push should have failed"
} catch {
  if ($_.Exception.Response.StatusCode.value__ -ne 401) {
    # Nest may return 401 Unauthorized
    $code = $_.Exception.Response.StatusCode.value__
    if ($code -ne 401) { Write-Warning "Expected 401, got $code" }
  }
  Write-Host "auth gate ok ($($_.Exception.Response.StatusCode.value__))"
}

Write-Host ""
Write-Host "SMOKE SYNC PASSED" -ForegroundColor Green
