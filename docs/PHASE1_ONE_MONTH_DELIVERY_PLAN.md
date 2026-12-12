# Clinical OS (BD) — Phase 1 One-Month System Skeleton

**Official Delivery Plan** · Document ID `COS-BD-P1-1M-2026-12` · Version 1.0 · 1 December 2026  
**Audience:** Founders, sponsors, clinic partners, non-technical decision makers  
**Classification:** Internal — Official Use  

> **PDF is the official artifact.** Generate with: `python scripts/build_phase1_official_pdf.py`  
> Output: [`PHASE1_ONE_MONTH_DELIVERY_PLAN.pdf`](./PHASE1_ONE_MONTH_DELIVERY_PLAN.pdf)

---

## 1. Executive Summary (for decision makers)

Within **one month**, Clinical OS will deliver a **workable basic skeleton** of the full system — not a finished commercial product. The skeleton connects three workspaces so a simple clinic day can be demonstrated end to end.

**In plain language:** by month-end you should see a connected system where an admin prepares accounts, an assistant manages the waiting queue on the web, and a doctor writes and prints a prescription on the desktop — all using the same shared records.

| Question | Answer |
|---|---|
| What will you get? | Doctor Desktop + Assistant Web + Admin Panel on one shared system, able to run a simple digital clinic day |
| What will you not get? | A finished market product with advanced alerts, SMS/WhatsApp, pharmacy/lab ecosystem, or commercial polish |
| Why this target? | A complete product cannot honestly be finished in 30 days; a connected skeleton can |
| How is success judged? | Doctor, assistant, and admin each complete their basic job in one live demo |

---

## 2. Purpose

Freeze Phase 1 around three surfaces only:

1. **Desktop app for doctors**
2. **Web panel for assistants**
3. **Admin panel** for data control, monitoring, and basic operations

Everything else is deferred on purpose.

---

## 3. What we are building

| Workspace | Who | Purpose |
|---|---|---|
| Doctor Desktop | Doctor | Find patient, write Rx, print, basic history |
| Assistant Web | Receptionist / assistant | Serial, vitals, fees — no full clinical chart |
| Admin Web | Platform / clinic admin | Users, chambers, medicine control, basic monitoring |

**Clinic-day loop:** Patient arrives → Assistant prepares queue → Doctor consults and prescribes → Record saved → Admin oversees.

---

## 4. Starting point

Foundations already exist (API, database, desktop shell, assistant/admin panels, medicine search, basic print). This month connects them into one demonstrable skeleton. Remaining gaps: demo storage on doctor path, incomplete monitoring, and flows not yet one smooth loop.

---

## 5. Success definition

1. Admin manages users/chambers/medicine control + basic status  
2. Assistant runs register → serial → vitals → fee  
3. Doctor opens that patient, writes/saves/prints Rx  
4. One shared system with role privacy  
5. Demo-ready for internal review  

---

## 6. In scope

**Doctor:** login, queue/search, compose Rx, medicine search, save, print, chamber select, basic online indicator  

**Assistant:** login, patient create/search, queue/serial, fee, vitals, status changes, no clinical chart  

**Admin:** users, chambers, staff assignment, medicine ranking, health/activity monitoring, demo setup ops  

**Shared:** login/roles, shared clinical data, runnable setup + demo accounts  

## 7. Out of scope

Advanced CDSS, SMS/WhatsApp, pharmacy/patient apps, hospital/lab, billing suite, deep offline encryption, national health ID, marketing polish, large analytics.

---

## 8. Demo story

1. Admin creates Doctor A, Assistant B, Chamber “Green Life”  
2. Assistant registers Karim, serial #12, BP + fee  
3. Doctor prescribes, saves, prints  
4. Admin confirms records in admin panel  

## 9. Four-week schedule

| Week | Focus | Outcome | Status (2026-12-05) |
|---|---|---|---|
| 1 | Connect three apps; stabilize login/roles | Role access on one system | Done (foundation) |
| 2 | Assistant queue + Admin ops | Arrival→serial→vitals→fee; admin controls | Done (foundation) |
| 3 | Doctor shared-data prescribe path | Prescribe→save→print from shared records | Done (JWT + shared Postgres) |
| 4 | Harden + demo + acceptance | Signed-off skeleton baseline | Engineering done — human tick [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md) + live SMS/update feed ops still outstanding |

## 10–11. Team & acceptance

Lean team: product lead, full-stack lead, desktop engineer, web engineer, part-time clinical/data + reviewers.

Acceptance checklist (all must pass): admin ops; assistant queue; doctor prescribe/print; assistant privacy; one shared system; non-tech demo script; deferred-features list written.

## 12–15. Risks, communication, approval

Protect deadline by freezing scope, prioritizing shared-data prescribe path, accepting “workable” over “perfect,” and reviewing weekly against the acceptance checklist only.

**Approval:** Product/Founder Sponsor · Technical Lead · Clinical Advisor (optional)  
**Document control:** COS-BD-P1-1M-2026-12 · Official · Next review: end of Week 1
