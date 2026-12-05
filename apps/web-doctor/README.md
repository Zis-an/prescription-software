# Clinical OS — Doctor (React / Vite)

JWT doctor shell — Electron **default** UI (pad print, Phase A–D speed UI, sync/EHR merge).

## Run

```bash
cd apps/web-doctor
npm install
npm run dev          # http://localhost:5177
npm run build        # dist/ for Electron loadFile
```

## Electron

```bash
# Built dist (default)
npm run build
cd ../desktop && npm run build:main && npm start

# Hot reload
npm run dev
cd ../desktop && npm run start:doctor-vite

# Legacy HTML prototype
cd ../desktop && npm run start:doctor-html
```

Print assets: Electron IPC `readPrintAsset`, or Vite `/print-kit` → `templates/`.

## Scope

- Login (OTP + BMDC)
- Workbench: queue, templates 1–6, chronic/fav chips, CDSS, advice/follow-up, keyboard path, metrics
- PadRender print (A4/A5, EN+BN)
- Patients / queue pages
- Sync outbox + local EHR merge on pull + conflict panel
- Desktop IPC bridge

Sync smoke: `powershell -File scripts/smoke-sync.ps1`
