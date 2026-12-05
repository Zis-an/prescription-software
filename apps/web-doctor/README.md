# Clinical OS — Doctor (React / Vite)

JWT doctor shell ported from `app-templates/frontend/clinical-os-doctor`.

## Run

```bash
cd apps/web-doctor
npm install
npm run dev
```

Dev server: `http://localhost:5177`

## Electron

From `apps/desktop` (API should already be running):

```bash
# Terminal A
cd apps/web-doctor && npm run dev

# Terminal B
npm run start:doctor-vite
```

`CLINICAL_OS_URL=http://localhost:5177` loads this app; preload still exposes `window.clinicalOSDesktop`.

Set `CLINICAL_OS_DOCTOR_UI=vite` to prefer `apps/web-doctor/dist` over the HTML prototype when packaged / loadFile.

## Scope (v0.1)

- Login (OTP + BMDC)
- Workbench queue → medicine search → sign Rx
- Patients search + queue list
- Desktop IPC bridge helpers
- Online/offline sync (`src/sync/engine.ts`): JWT push/pull, outbox, offline sign fallback, Sync now chip

Still on HTML prototype until ported: pad print, Phase A–D speed UI, local demo DB merge UI.

Sync smoke (API running): `powershell -File scripts/smoke-sync.ps1`
