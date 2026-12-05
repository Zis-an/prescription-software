# Clinic-day demo script (Phase 1 acceptance)

**Audience:** Non-technical reviewers + engineers  
**Goal:** Prove Admin → Assistant → Doctor → Admin on **one shared Postgres** system.  
**Related:** [`PHASE1_ONE_MONTH_DELIVERY_PLAN.md`](./PHASE1_ONE_MONTH_DELIVERY_PLAN.md)

> **Status (2026-12-05): PENDING — human run.**  
> Kawsar will complete this checklist later with a non-tech reviewer. Same deferred ops bucket: buy SMS/WhatsApp credit → notify env → `AUTH_OTP_MODE=live`. Doctor Electron defaults to **React** (`apps/web-doctor`); HTML via `CLINICAL_OS_DOCTOR_UI=html`. Agents should **remind** about these when discussing Phase 1 / release readiness.

---

## Prerequisites

1. Native PostgreSQL running (see [`LOCAL_SETUP.md`](./LOCAL_SETUP.md)).
2. API:

```powershell
cd apps\api
npm install
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
```

3. Panels + desktop (separate terminals):

```powershell
cd apps\web-admin; npm install; npm run dev          # :5173
cd apps\web-assistant; npm install; npm run dev      # :5174
cd apps\web-doctor; npm install; npm run build       # React doctor dist
cd apps\desktop; npm install; npm run build:main; npm start   # Electron → web-doctor
# Hot reload: web-doctor `npm run dev` + desktop `npm run start:doctor-vite`
```

Optional API-only dry run: `powershell -File scripts/demo-clinic-day.ps1`

---

## Seeded accounts

| Role | Login | Password / OTP |
|---|---|---|
| SUPER_ADMIN | `superadmin@clinicalos.local` | `SuperAdmin123!` |
| ADMIN | `admin@clinicalos.local` | `Admin123!` |
| ASSISTANT | `assistant@clinicalos.local` | `Assistant123!` |
| DOCTOR | phone `+8801711000000` | OTP `123456` (or password `Doctor123!`) |

Seeded patient: **Karim Hossain** · `+8801811000001` · Green Life Chamber

---

## Demo story (≈10 minutes)

### 1. Admin prepares the chamber

1. Open http://localhost:5173 → sign in as ADMIN or SUPER_ADMIN.
2. Confirm **Users** includes Doctor Ayesha + Assistant Rina (or create them).
3. Confirm **Chambers** includes **Green Life Chamber**.
4. Open **Dashboard** — note “Recent prescriptions” (may already show seed Rx `DEMO01`).

**Pass:** Admin can list users/chambers and see the dashboard.

### 2. Assistant checks in Karim

1. Open http://localhost:5174 → sign in as ASSISTANT.
2. Select **Green Life Chamber**.
3. Patient search: type `Karim` → select **Karim Hossain**  
   (or use **Register patient** if you want a new name).
4. Enter fee `800`, BP `130/85`, pulse `78` → **Assign serial**.
5. Confirm row appears in **Today’s queue** (waiting).
6. Confirm the panel does **not** show diagnosis / full Rx chart.

**Pass:** Serial + vitals + fee on shared queue; no clinical chart.

### 3. Doctor prescribes from shared queue

1. Open Clinical OS desktop → Doctor sign-in with phone + OTP `123456`  
   (do **not** use “Local demo only” for this acceptance).
2. **Queue** or workbench left rail shows Karim from the API.
3. Open Karim → add a medicine (e.g. search `Napa` or `Amodis`) → **Sign & print**.
4. Confirm toast with **verify** code; pad print dialog uses PadRender template.
5. Prior prescriptions list refreshes from the server.

**Pass:** Prescribe/save/print against shared patient; not localStorage-only.

### 4. Admin confirms the record

1. Return to Admin → **Dashboard**.
2. **Recent prescriptions** shows Karim’s new Rx with verify code.
3. Optional: **Audit** shows `prescription.sign`.

**Pass:** Admin sees the signed Rx without leaving the shared system.

---

## Acceptance checklist

| # | Criterion | Pass? |
|---|---|---|
| 1 | Admin ops (users/chambers/medicine ranking) | ☐ |
| 2 | Assistant register → serial → vitals → fee | ☐ |
| 3 | Doctor prescribe/print from shared records | ☐ |
| 4 | Assistant privacy (no full chart) | ☐ |
| 5 | One shared system end-to-end | ☐ |
| 6 | This demo script used with a non-tech reviewer | ☐ |
| 7 | Deferred features still out of scope (see [`DEFERRED_FEATURES.md`](./DEFERRED_FEATURES.md)) | ☐ |

---

## Deferred (do not demo as “done”)

Canonical list: [`DEFERRED_FEATURES.md`](./DEFERRED_FEATURES.md).

- Advanced CDSS / DDI
- Live SMS / WhatsApp (dry-run gateway only until credit + `AUTH_OTP_MODE=live`)
- Pharmacy/lab ecosystem polish
- Full FHIR Bundle export / national health ID
- External BMDC registry (format check only today)

---

*Phase 1 Week 4 — harden + acceptance.*
