# Clinical OS — API-level clinic-day acceptance (Admin → Assistant → Doctor → Admin)
# Usage: powershell -File scripts/demo-clinic-day.ps1
# Requires: API on http://localhost:3001 (npm run start:dev in apps/api)

$ErrorActionPreference = "Stop"
$base = if ($env:CLINICAL_OS_API_URL) { $env:CLINICAL_OS_API_URL.TrimEnd("/") } else { "http://localhost:3001" }

function Login([hashtable]$body) {
  return Invoke-RestMethod -Uri "$base/auth/login" -Method POST -ContentType "application/json" -Body ($body | ConvertTo-Json)
}

Write-Host "API: $base"
try {
  $null = Invoke-RestMethod -Uri "$base/health" -TimeoutSec 3
} catch {
  throw "API not reachable at $base/health — start apps/api first."
}

$admin = Login @{ email = "admin@clinicalos.local"; password = "Admin123!" }
$adminH = @{ Authorization = "Bearer $($admin.accessToken)" }
Write-Host "[OK] Admin:" $admin.user.fullName

$asst = Login @{ email = "assistant@clinicalos.local"; password = "Assistant123!" }
$asstH = @{ Authorization = "Bearer $($asst.accessToken)"; "Content-Type" = "application/json" }
$chambers = Invoke-RestMethod -Uri "$base/chambers" -Headers @{ Authorization = $asstH.Authorization }
$chamberId = ($chambers | Where-Object { $_.name -like "*Green Life*" } | Select-Object -First 1).id
if (-not $chamberId) { $chamberId = $chambers[0].id }

$patientPage = Invoke-RestMethod -Uri "$base/patients?q=Karim" -Headers @{ Authorization = $asstH.Authorization }
$patients = @($patientPage.items)
if (-not $patients -or $patients.Count -lt 1) { throw "Seed patient Karim not found — run prisma db seed" }
$patientId = $patients[0].id

$q = Invoke-RestMethod -Uri "$base/queue" -Method POST -Headers $asstH -Body (@{
  chamberId = $chamberId
  patientId = $patientId
  feeBdt = 800
  vitalsJson = @{ bp = "130/85"; pulse = 78 }
} | ConvertTo-Json)
Write-Host "[OK] Assistant queued serial #$($q.serial) for $($patients[0].name)"

$null = Invoke-RestMethod -Uri "$base/auth/otp/request" -Method POST -ContentType "application/json" -Body (@{ phone = "+8801711000000" } | ConvertTo-Json)
$doc = Login @{ phone = "+8801711000000"; otp = "123456"; bmdc = "A-54321" }
$docH = @{ Authorization = "Bearer $($doc.accessToken)"; "Content-Type" = "application/json" }
$queue = Invoke-RestMethod -Uri "$base/queue?chamberId=$chamberId" -Headers @{ Authorization = $docH.Authorization }
$seen = $queue | Where-Object { $_.patientId -eq $patientId -or $_.patient.id -eq $patientId }
if (-not $seen) { throw "Doctor cannot see queued patient on shared API" }
Write-Host "[OK] Doctor sees queue item #$($seen[0].serial)"

$rx = Invoke-RestMethod -Uri "$base/prescriptions/sign" -Method POST -Headers $docH -Body (@{
  patientId = $patientId
  chamberId = $chamberId
  diagnosis = "Clinic-day acceptance HTN follow-up"
  advice = "Low salt; continue current antihypertensives"
  lines = @(
    @{
      brand = "Amodis"
      generic = "Amlodipine"
      strength = "5 mg"
      dose = "1 tablet"
      frequency = "OD"
      duration = "30 days"
      instructions = "After food"
    }
  )
} | ConvertTo-Json -Depth 5)
Write-Host "[OK] Doctor signed Rx verify=$($rx.verifyCode)"

Invoke-RestMethod -Uri "$base/queue/$($q.id)" -Method PATCH -Headers $docH -Body (@{ status = "done" } | ConvertTo-Json) | Out-Null

$rxList = Invoke-RestMethod -Uri "$base/prescriptions?take=8" -Headers $adminH
$found = $rxList | Where-Object { $_.id -eq $rx.id }
if (-not $found) { throw "Admin dashboard list missing newly signed Rx" }
Write-Host "[OK] Admin sees Rx for $($found.patient.name) · $($found.verifyCode)"
Write-Host ""
Write-Host "DEMO LOOP PASSED — continue with UI walkthrough in docs/DEMO_CLINIC_DAY.md"
exit 0
