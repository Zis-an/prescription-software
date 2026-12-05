# Deferred features (Phase 1 acceptance)

Written list for clinic-day / sponsor acceptance. Items here are **intentionally not** required to close Phase 1 Week 4 engineering, but must be visible so reviewers know what is out of scope.

See also: [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md), [`PHASE1_ONE_MONTH_DELIVERY_PLAN.md`](./PHASE1_ONE_MONTH_DELIVERY_PLAN.md) §7, [`DEVELOPER.md`](./DEVELOPER.md) §4.3 / §14.

## Human / ops (do with clinic-day)

| Item | Status | Notes |
|------|--------|--------|
| Clinic-day UI acceptance | Outstanding | Non-tech reviewer + Kawsar tick `DEMO_CLINIC_DAY.md` |
| Live SMS / WhatsApp credit | Outstanding | Buy credit → provider env → `AUTH_OTP_MODE=live` |
| Hosted desktop update feed | Outstanding | electron-updater foundation exists; needs published `latest.yml` URL |

## Partner-dependent

| Item | Status | Notes |
|------|--------|--------|
| External BMDC registry | Waiting | `BMDC_VERIFY_MODE=external` + `BMDC_VERIFY_URL` when partner API exists |

## Engineering backlog (post–Phase 1 skeleton)

| Item | Status | Notes |
|------|--------|--------|
| DGDA auto-import | Planned | Nightly/on-demand DGDA → `medicines` + offline pack; preserve ranking |
| Per-doctor / discipline favorites | Planned | Replace global/demo medicine cache |
| Full FHIR Bundle export | Planned | Beyond patient PDF / mapping JSON |
| CI/CD + staging | Planned | Pipelines, migrate/seed, error tracking |
| Advanced CDSS depth | Phase 2 | DDI severity, ped dosing, pregnancy/renal/hepatic |
| Lab partner / LIS attach | Phase 2+ | Report push into timeline |
| National ID / DGHS pack | Phase 4 | National alignment |

## Explicitly out of Phase 1 product scope

Advanced hospital billing suite, telemedicine, multi-AZ failover as a product promise, marketing polish, large public-health analytics.
