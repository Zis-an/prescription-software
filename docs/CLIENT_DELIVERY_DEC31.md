# Client delivery plan — 7 Dec to 31 Dec 2026

**Audience:** Kawsar + engineers · **Source of truth for client visits this month**  
**Related:** [`PHASE1_ONE_MONTH_DELIVERY_PLAN.md`](./PHASE1_ONE_MONTH_DELIVERY_PLAN.md) (older skeleton), [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md), [`DEMO_PHARMA_BIND.md`](./DEMO_PHARMA_BIND.md), [`client-progress/`](./client-progress/)

> Phase 1 clinic-day UI acceptance ([`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md)) is still outstanding (non-tech reviewer). Do not block other engineering on that tick alone. **Live SMS/WhatsApp** is now **in scope for 31 Dec** (ops + demo).

---

## What “today” (8 Dec) shows the client

On branch `client-demo` (starter surfaces only — not the full product):

| Surface | Delivered 8 Dec |
|---|---|
| Doctor desktop starter | Patient name, medicine search → Rx draft, browsable Library (500 cases / 500 guidelines), LAN share URL (**Part A**, from 7 Dec) |
| Admin client package | **Part B draft:** Pharma bind UI (`/client.html`) — bind doctors + company + spotlight (no Super Controls) |
| Assistant | Bare draft shell (Part D still later) |
| Explicitly **not** shown | Full workbench, mic, subscriptions, Super Controls, full Drug KB ops, anatomy studio |

> **Plan change (8 Dec):** Part B (originally Tue 9) is pulled forward and shown today.

**Pharmaceutical product binding** means **both**:

1. **Focused product spotlight** — workbench left/bottom under queue (`PharmaSpotlight`)
2. **Doctor↔pharma search boost** — bound doctors see that company’s brands floated to the top of medicine search; unbound doctors keep normal relevance + global boost

---

## In scope by 31 Dec (client-visible)

1. **Doctor desktop** — login, open queue patient, compose Rx (medicine search), save/sign, print pad; pharma spotlight; bound search ranking
2. **Assistant web** — login, register/search patient, serial + vitals + fee, today’s queue (no clinical chart)
3. **Admin web** — users, chambers, staff links, medicine list + basic ranking, pharma bind UI (doctor ↔ company/product)
4. **Shared clinic-day loop** on one Postgres/API
5. **3D anatomy studio** — doctor can open Library anatomy kits and use the interactive studio (explode / layers / clip). Depth enough for a live client demo; not every specialty model.
6. **Live SMS / WhatsApp** — buy provider credit, set notify env, `AUTH_OTP_MODE=live`; doctor OTP and/or Rx share notify works on a real handset for the Dec 31 demo
7. **Client delivery style** — part-by-part on `client-demo`; full surfaces only when explicitly unlocked for a visit

## Out of scope by 31 Dec (serve later)

- Mic / field dictation (doctor + assistant)
- Subscriptions, clinic store, plans, Mark-paid billing, public store
- Super Admin **Super Controls** (feature kill-switches, brand colors, maintenance banner, blocklist ops UI)
- Helper / diagnose
- Library as a **product promise** (full curated guidelines/journals catalog marketed as complete — starter shelf / anatomy demo only)
- BMDC external, hosted `.exe` / update feed
- Advanced CDSS, pharmacy/patient production apps, FHIR-as-product, deep offline marketing claims

### What those deferred items are (brief)

| Item | What it is | Why it exists / purpose | Why later |
|---|---|---|---|
| **Clinic store** | Public web page (`web-store`) where a clinic picks a plan and downloads the desktop app | Commercial onboarding without sales hand-holding | Not needed to prove Rx + queue + bind |
| **Mark-paid billing** | Super Admin marks a clinic subscription paid/active after offline bKash/bank | Manual money collection until a payment gateway | No live gateway this month |
| **Public store** | Same storefront exposed for self-serve signup | Scale sales | Client demo uses seeded accounts |
| **Feature kill-switches** | Super Controls checkboxes that turn Helper/Mic/search/etc. off clinic-wide | Remote ops lockdown without redeploy | Client package only needs Pharma bind, not the full control panel |
| **Blocklist ops UI** | Admin field to hide drug name substrings from search | Compliance / remove bad brands from OPD search | Ranking + bind cover the paid-placement story |
| **Helper / diagnose** | Floating doctor chat that answers “how do I…?” and translates technical errors | Support non-tech users in-app | Nice-to-have; not the clinic-day loop |
| **Library as product promise** | Marketing the full guidelines/journals shelf as a finished content product | Long-term teaching/reference value | Anatomy studio is in scope; full content catalog is not |
| **BMDC external** | Call a partner API to verify BM&DC registration numbers | Trust / regulator alignment | Partner URL not available; format check is enough for now |
| **Hosted .exe / update feed** | API serves `/updates/desktop`; publish via Admin or `publish-desktop-update.ps1` | Real installs and auto-update in the field | Still need production `PUBLIC_API_URL` + first clinic `.exe` ship |
| **Advanced CDSS** | Deep drug–drug / pregnancy / renal dosing alerts | Clinical safety product | Only light inline alerts exist; depth is Phase 2 |
| **Pharmacy / patient production apps** | Full pharmacist verify UI + patient share PWA as shipped products | End-to-end Rx lifecycle outside the chamber | Doctor/assistant/admin prove the chamber loop first |
| **FHIR-as-product** | Selling FHIR Bundle export as an integration feature | Hospital / HIE interoperability | API foundation exists; not a client demo pillar |
| **Deep offline marketing claims** | Promising encrypted multi-day offline sync as bulletproof | Chamber internet drops | Sync foundation exists; don’t oversell yet |

---

## Bind model (Dec 31)

| Field | Role |
|---|---|
| `sponsorEnabled` + spotlight title/image/link | Focused product on doctor UI |
| `sponsorTargetMode` `all` \| `selected` + `sponsorDoctorIds` | Which doctors see spotlight |
| `sponsorCompany` | Case-insensitive match on `medicines.company` for **search re-rank** when that doctor is bound |

Bound doctor search: company matches float to the top (then global `boost_score` / favorites). Unbound doctors: unchanged order.

---

## Day-by-day calendar (7 → 31 Dec)

Work days = build; weekends = buffer / client visit polish only.

### Week A — Freeze client slices + pharma bind foundation (7–13 Dec)

| Date | Deliver / build | Client-visible part |
|---|---|---|
| **Sun 7 (done)** | Starter doctor + library + LAN share | Part A: Doctor starter shelf |
| **Mon 8 (today — plan shifted)** | API: `sponsorCompany` + search re-rank **and** Admin UI: bind doctors + company + spotlight (no Super Controls); seed Ayesha↔Square | **Part B draft: Admin pharma bind** (pulled from Tue 9) |
| **Tue 9** | Buffer / polish Part B shots in `docs/client-progress`; prep Part C | Part B polish (was build day) |
| **Wed 10** | Doctor: spotlight + bound search; hide mic/helper on client flags | Part C draft: Doctor bind demo |
| **Thu 11** | Assistant client slice: queue only; strip mic | Part D draft: Assistant desk |
| **Fri 12** | Soft client visit if needed (Parts A+B; optional C if ready) | Soft client visit |
| **Sat–Sun 13–14** | Buffer / screenshots in `docs/client-progress` | — |

### Week B — Real prescribe loop + anatomy (15–21 Dec)

| Date | Deliver / build | Client-visible part |
|---|---|---|
| **Mon 15** | Doctor: queue → patient → Rx from API search | Part E: Prescribe path |
| **Tue 16** | Doctor: save/sign + print pad | Part E continued |
| **Wed 17** | Admin: users + chambers (no Plans/Subscriptions/Super Controls) | Part F: Admin ops |
| **Thu 18** | End-to-end clinic-day dry run | Internal rehearsal |
| **Fri 19** | Harden ranking edge cases; enable **3D anatomy** path in client unlock (Library → Anatomy studio) | Part G: Anatomy demo |
| **Sat–Sun 20–21** | Buffer; optional mid-month show of Parts E–F–G | Mid checkpoint |

### Week C — Live notify + packaging (22–28 Dec)

| Date | Deliver / build | Client-visible part |
|---|---|---|
| **Mon 22** | `client-demo` unlock map + live/LAN scripts | Delivery playbook |
| **Tue 23** | Seed/demo data polish; anatomy kits smoke | — |
| **Wed 24** | Bug bash: print, queue sync, bind targeting, 3D studio | — |
| **Thu 25** | Holiday buffer / light fixes | — |
| **Fri 26** | **Live SMS/WhatsApp:** buy credit → env → `AUTH_OTP_MODE=live`; OTP + share dry-run on real phone; non-tech clinic-day dry run | Pre-acceptance + Part H: Live notify |
| **Sat–Sun 27–28** | Fix list from dry run | — |

### Week D — Close Dec 31 package (29–31 Dec)

| Date | Deliver / build | Client-visible part |
|---|---|---|
| **Mon 29** | Final package freeze (Rx + bind + anatomy + live notify) | **Dec 31 package freeze** |
| **Tue 30** | Regression + LAN/client-demo scripts + shots | — |
| **Wed 31** | Client delivery day; hand deferred list (mic, store, Super Controls, etc.) | **Milestone delivery** |

---

## Definition of done (31 Dec)

1. Admin binds Doctor A to Pharma Company X and sets spotlight product.
2. Assistant checks in a patient (serial/vitals/fee).
3. Doctor A opens patient, searches — Company X brands at top; spotlight left/bottom; Rx saved/printed.
4. Doctor B (unbound) searches — normal order.
5. Doctor opens **3D anatomy studio** from Library (at least one kit demoable).
6. **Live SMS/WhatsApp** path works for OTP and/or Rx share on a real handset (`AUTH_OTP_MODE=live`).
7. Mic, subscriptions/store, and Super Controls are **not** required in the demo.

## Client visit parts (progressive)

| Part | Unlock when asked |
|---|---|
| A | Doctor starter (Rx draft + library shelf) |
| B | Admin pharma bind |
| C | Doctor spotlight + bound search |
| D | Assistant queue desk |
| E | Full prescribe → print |
| F | Admin users/chambers |
| G | 3D anatomy studio |
| H | Live SMS/WhatsApp notify |

Default visit: show only unlocked parts. Checkout `client-demo`, then `powershell -File scripts/client-demo-live.ps1` (or `scripts/lan-doctor-share.ps1` for LAN). Progressive unlock: `powershell -File scripts/client-demo-unlock.ps1 -Parts A,B,C,D,E,F,G`.
