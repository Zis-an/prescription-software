# Deferred features (Phase 1 acceptance)

Written list for clinic-day / sponsor acceptance. Items here are **intentionally not** required to close Phase 1 Week 4 engineering, but must be visible so reviewers know what is out of scope.

See also: [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md), [`PHASE1_ONE_MONTH_DELIVERY_PLAN.md`](./PHASE1_ONE_MONTH_DELIVERY_PLAN.md) §7, [`DEVELOPER.md`](./DEVELOPER.md) §4.3 / §14.

## Human / ops (do with clinic-day)

| Item | Status | Notes |
|------|--------|--------|
| Clinic-day UI acceptance | Outstanding | Non-tech reviewer + Kawsar tick `DEMO_CLINIC_DAY.md` |
| Live SMS / WhatsApp credit | Outstanding | Buy credit → provider env → `AUTH_OTP_MODE=live` |
| Hosted desktop update feed | Done (API-hosted) | API serves `GET /updates/desktop`; publish via Admin Releases or `scripts/publish-desktop-update.ps1` — still need a real production `PUBLIC_API_URL` + first field installers |
| Host real Windows `.exe` for store | Done (path) | Same feed folder; store uses `DesktopRelease.downloadUrl` after publish — production HTTPS host still ops |
| Live payment gateway | Deferred | Clinic store uses manual bKash/bank + Super Admin Mark paid / Activate until gateway chosen |

## Partner-dependent

| Item | Status | Notes |
|------|--------|--------|
| External BMDC registry | Waiting | `BMDC_VERIFY_MODE=external` + `BMDC_VERIFY_URL` when partner API exists |

## Engineering backlog (post–Phase 1 skeleton)

| Item | Status | Notes |
|------|--------|--------|
| DGDA auto-import | Done (foundation) | Pack refresh via `import-dgda-medicines.py`; upsert `POST /medicines/dgda-sync` preserves ranking |
| Per-doctor / discipline favorites | Done (foundation) | `doctor_medicine_prefs` + `GET/PUT /medicines/prefs`; search boosts favorites by specialty |
| Full FHIR Bundle export | Done (foundation) | `GET /prescriptions/:id/fhir` R4 Bundle (Patient + Practitioner + MedicationRequest) |
| CI/CD + staging | Done (foundation) | GitHub Actions CI (API + web-doctor + web-admin + doc sync check); staging env still ops |
| Advanced CDSS depth | Done (foundation) | Doctor workbench: DDI + pregnancy/lactation + renal/hepatic + duplicates; flags chips; ped weight hint |
| Lab partner / LIS attach | Done (foundation) | `lab_observations` + `GET/POST /patients/:id/labs` + `POST /labs/lis-ingest`; workbench attach UI |
| National ID / DGHS pack | Phase 4 | National alignment |

## Explicitly out of Phase 1 product scope

Advanced hospital billing suite, telemedicine, multi-AZ failover as a product promise, marketing polish, large public-health analytics.
