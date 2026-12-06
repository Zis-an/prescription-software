# Clinical OS — Entry points & role workflows

**Audience:** Product, engineering, clinic ops  
**As of:** 2026-12-06  
**Companion:** [`WORKFLOW.md`](./WORKFLOW.md) · [`USAGE_GUIDE.md`](./USAGE_GUIDE.md) · [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md)

GitHub renders the Mermaid diagrams below.  
Colors: Store (teal-green) · Assistant (blue) · Doctor (green) · Patient (cyan) · Pharmacy (orange) · Admin (purple).

> **Phase 1 reminder:** End-to-end clinic-day acceptance is still a **human** checklist in [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md). Live SMS / `AUTH_OTP_MODE=live` stays deferred with that run.

---

## 1. Two loops to know

| Loop | Purpose |
|---|---|
| **Clinic onboarding** | Public store → download / register clinic / join staff → admin activates subscription |
| **Chamber day** | Assistant check-in → doctor prescribe → patient share → pharmacy verify → admin sees audit |

```mermaid
flowchart TB
  subgraph onboard["Clinic onboarding"]
    STO["Store :5180<br/>Download · register · join"]:::store
    ADM0["Admin :5173<br/>Mark paid / Activate"]:::admin
    STO --> ADM0
  end

  subgraph day["Chamber day"]
    AST["Assistant :5174"]:::assistant
    DOC["Doctor :5177 / Desktop"]:::doctor
    PAT["Patient :5175"]:::patient
    PHA["Pharmacy :5176"]:::pharmacy
    ADM1["Admin dashboard / audit"]:::admin
    AST --> DOC --> PAT
    DOC --> PHA
    DOC --> ADM1
  end

  ADM0 -.->|ACTIVE sub + staff| AST
  ADM0 -.->|ACTIVE sub + staff| DOC

  classDef store fill:#0f4c3a,stroke:#34d399,color:#e2e8f0
  classDef assistant fill:#1e3a5f,stroke:#60a5fa,color:#e2e8f0
  classDef doctor fill:#14532d,stroke:#4ade80,color:#e2e8f0
  classDef patient fill:#134e4a,stroke:#2dd4bf,color:#e2e8f0
  classDef pharmacy fill:#7c2d12,stroke:#fb923c,color:#e2e8f0
  classDef admin fill:#4c1d95,stroke:#c084fc,color:#e2e8f0
```

---

## 2. Visit lifecycle (chamber-day happy path)

```mermaid
flowchart LR
  A["1 Arrival<br/>Find / register"]:::assistant
  B["2 Queue<br/>Serial · fee · vitals"]:::assistant
  C["3 Consult<br/>Complaint · Dx"]:::doctor
  D["4 Compose<br/>Drugs · CDSS"]:::doctor
  E["5 Sign<br/>Print · share"]:::doctor
  F["6 Patient<br/>Share · PDF"]:::patient
  G["7 Pharmacy<br/>Verify code"]:::pharmacy

  A --> B --> C --> D --> E
  E --> F
  E --> G
  F --> G

  classDef assistant fill:#1e3a5f,stroke:#60a5fa,color:#e2e8f0
  classDef doctor fill:#14532d,stroke:#4ade80,color:#e2e8f0
  classDef patient fill:#134e4a,stroke:#2dd4bf,color:#e2e8f0
  classDef pharmacy fill:#7c2d12,stroke:#fb923c,color:#e2e8f0
```

Shared system proof (Phase 1): Admin prepares chamber → Assistant queues Karim → Doctor signs from shared Postgres → Admin dashboard shows the Rx. Script: [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md).

---

## 3. App entry points

| Actor | Surface | Port / launch | Primary jobs |
|---|---|---|---|
| **_(public)_** | `apps/web-store` | `:5180` | Windows download, plan catalog, register clinic, staff invite join |
| **Doctor** | `apps/web-doctor` (+ `apps/desktop`) | `:5177` / Electron | Workbench, Queue, Patients, Library; Helper / Anatomy / Mic when entitled |
| **Assistant** | `apps/web-assistant` | `:5174` | Register patient, serial, fee, vitals, today’s queue |
| **Patient** | `apps/web-patient` | `:5175` + share token URL | View Rx, download PDF, show verify code |
| **Pharmacist** | `apps/web-pharmacy` | `:5176` | Enter verify code (no login) |
| **Admin** | `apps/web-admin` | `:5173` | Users, chambers, Drug KB, library publish, sync conflicts, audit; Super Admin also plans / subs / releases / org controls |
| **API** | `apps/api` | `:3001` | JWT RBAC, Rx, queue, sync, billing, library, helper |

```mermaid
flowchart TB
  subgraph clients["Role surfaces"]
    Sto["Store<br/>web-store :5180"]:::store
    Doc["Doctor<br/>web-doctor :5177 · Desktop"]:::doctor
    Ast["Assistant<br/>web-assistant :5174"]:::assistant
    Pat["Patient<br/>web-patient :5175"]:::patient
    Pha["Pharmacy<br/>web-pharmacy :5176"]:::pharmacy
    Adm["Admin<br/>web-admin :5173"]:::admin
  end

  API["NestJS API :3001<br/>Auth · RBAC · Sync · Audit · Billing"]

  Sto --> API
  Doc --> API
  Ast --> API
  Pat --> API
  Pha --> API
  Adm --> API

  classDef store fill:#0f4c3a,stroke:#34d399,color:#e2e8f0
  classDef assistant fill:#1e3a5f,stroke:#60a5fa,color:#e2e8f0
  classDef doctor fill:#14532d,stroke:#4ade80,color:#e2e8f0
  classDef patient fill:#134e4a,stroke:#2dd4bf,color:#e2e8f0
  classDef pharmacy fill:#7c2d12,stroke:#fb923c,color:#e2e8f0
  classDef admin fill:#4c1d95,stroke:#c084fc,color:#e2e8f0
```

**Doctor launch notes**

- Default Electron UI = React `apps/web-doctor` (build dist, or `npm run start:doctor-vite` against `:5177`).
- Legacy HTML prototype: `CLINICAL_OS_DOCTOR_UI=html`.
- Clinic-day acceptance: JWT / OTP path — not “Local demo only”.

---

## 4. Role workflows

### 4.1 Public store (clinic onboarding)

**Entry:** Browser → `http://127.0.0.1:5180` (no login)

```mermaid
flowchart LR
  S1["1 Download<br/>latest Windows build"]:::store
  S2["2 Browse plans<br/>feature matrix"]:::store
  S3["3 Register clinic<br/>owner + PENDING sub"]:::store
  S4["4 Join staff<br/>invite code"]:::store

  S1 --- S2
  S2 --> S3
  S3 -.->|after Admin activate| S4

  classDef store fill:#0f4c3a,stroke:#34d399,color:#e2e8f0
```

Staff join requires an **ACTIVE** subscription. Features on doctor/assistant APIs = plan **∩** org controls.

### 4.2 Doctor

**Entry:** Phone OTP (`123456` demo) or password · chamber session · `web-doctor` / Desktop

**Nav:** Workbench · Patients · Queue · Library *(if entitled)* · Helper dock · Sync chip

```mermaid
flowchart TD
  D0["0 Sign in JWT<br/>OTP / password"]:::doctor
  D1["1 Queue<br/>Waiting → Current"]:::doctor
  D2["2 Workbench<br/>Allergies · vitals · EHR"]:::doctor
  D3["3 Compose Rx<br/>DGDA / API search"]:::doctor
  D4["4 CDSS banners<br/>Override if needed"]:::doctor
  D5["5 Sign & print / Share<br/>pad · verify code"]:::doctor
  D6["6 Next serial<br/>or Patients / re-Rx"]:::doctor
  DX["Support<br/>Library · Helper · Anatomy · Mic"]:::doctor

  D0 --> D1 --> D2 --> D3 --> D4 --> D5 --> D6
  D6 -.-> D1
  D2 -.-> DX

  classDef doctor fill:#14532d,stroke:#4ade80,color:#e2e8f0
```

| Extra surface | When |
|---|---|
| **Library** | Guidelines, case studies, PDFs (admin-published) |
| **Helper dock** | Text/voice clinical assist + contacts (`POST /helper/ask`) |
| **3D Anatomy** | Interactive kits when `anatomy3d` entitled |
| **Mic / Alt+M** | Headset dictation on workbench fields when `dictation` entitled |
| **Sync now** | JWT outbox push + pull; conflicts surface for admin ack |

Offline: local write → outbox → `POST /sync/push` when online. Conflicts go to Admin **Sync conflicts**.

### 4.3 Assistant / Receptionist

**Entry:** Email/password · select chamber · `web-assistant`

```mermaid
flowchart LR
  A1["1 Enter chamber desk"]:::assistant
  A2["2 Search / Create patient<br/>sex includes Others"]:::assistant
  A3["3 Assign serial<br/>fee · vitals"]:::assistant
  A4["4 Today’s queue<br/>Waiting"]:::assistant

  A1 --> A2 --> A3 --> A4

  classDef assistant fill:#1e3a5f,stroke:#60a5fa,color:#e2e8f0
```

**Allowed:** demographics, serial, fee, vitals, queue status, optional Mic on fields.  
**Forbidden:** diagnosis, medications, allergies chart, clinical advice.

### 4.4 Patient

**Entry:** Share link / token · `web-patient` (no install, usually no login)

```mermaid
flowchart LR
  P1["1 Open share URL"]:::patient
  P2["2 Read Rx<br/>EN / BN instructions"]:::patient
  P3["3 Download PDF<br/>optional"]:::patient
  P4["4 Show verify code<br/>to pharmacy"]:::patient

  P1 --> P2 --> P3 --> P4

  classDef patient fill:#134e4a,stroke:#2dd4bf,color:#e2e8f0
```

Demo share token: `demo-share-karim`. Prefer newest link if Rx was amended.

### 4.5 Pharmacist

**Entry:** `web-pharmacy` — **no login**; verify code from pad or patient view

```mermaid
flowchart LR
  H1["1 Enter verify code"]:::pharmacy
  H2["2 Confirm latest Rx<br/>patient · BMDC · chamber"]:::pharmacy
  H3["3 Dispense lines"]:::pharmacy

  H1 --> H2 --> H3

  classDef pharmacy fill:#7c2d12,stroke:#fb923c,color:#e2e8f0
```

Demo code: `DEMO01`. Reject superseded / unverifiable codes.

### 4.6 Platform Admin

**Entry:** `SUPER_ADMIN` / `ADMIN` · `web-admin`

```mermaid
flowchart TD
  subgraph daily["Day-to-day ops"]
    U["Users + chamber assign"]:::admin
    C["Chambers"]:::admin
    D["Dashboard / recent Rx"]:::admin
    A["Audit"]:::admin
  end

  subgraph content["Clinical content"]
    M["Drug KB / Ranking"]:::admin
    L["Doctor library"]:::admin
  end

  subgraph platform["Super Admin only"]
    P["Plans"]:::admin
    S["Subscriptions<br/>Mark paid / Activate"]:::admin
    R["Desktop releases"]:::admin
    O["Super controls<br/>org feature gates"]:::admin
    X["Sync conflicts"]:::admin
    T["OTP support log"]:::admin
  end

  U --> C --> D --> A
  M --> L
  P --> S --> R
  O --> X

  classDef admin fill:#4c1d95,stroke:#c084fc,color:#e2e8f0
```

| Role | Can do |
|---|---|
| `ADMIN` | Users, chambers, dashboard, library publish, audit; ranking mostly view |
| `SUPER_ADMIN` | All of the above + plans, subscriptions, releases, org controls, medicine boost/rank, sync conflict close |

---

## 5. Seeded logins (local)

| Role | Login | Secret |
|---|---|---|
| SUPER_ADMIN | `superadmin@clinicalos.local` | `SuperAdmin123!` |
| ADMIN | `admin@clinicalos.local` | `Admin123!` |
| DOCTOR | phone `+8801711000000` / `ayesha.rahman@clinicalos.demo` | OTP `123456` or `Doctor123!` |
| ASSISTANT | `assistant@clinicalos.local` | `Assistant123!` |
| PATIENT | phone `+8801811000001` | `Patient123!` |
| PHARMACIST | `pharmacy@clinicalos.local` | `Pharmacy123!` |

Demo Rx: share `demo-share-karim` · verify `DEMO01`.

---

## 6. Related docs

| Doc | Purpose |
|---|---|
| [`DEMO_CLINIC_DAY.md`](./DEMO_CLINIC_DAY.md) | Week 4 shared-Postgres acceptance script |
| [`WORKFLOW.md`](./WORKFLOW.md) | Full clinical / ops narrative |
| [`USAGE_GUIDE.md`](./USAGE_GUIDE.md) | Day-to-day screens per role |
| [`DEVELOPER.md`](./DEVELOPER.md) | Architecture, modules, ports |
| [`DEFERRED_FEATURES.md`](./DEFERRED_FEATURES.md) | Explicitly not demo-done yet |
| [`../README.md`](../README.md) | Repo overview |
