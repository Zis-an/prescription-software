# Clinical OS — Desktop

Electron desktop client for the doctor workbench. Loads the same UI templates as the web app, with native print, local data dirs, and IPC stubs for offline sync.

## Prerequisites

- Node.js 20+ (LTS recommended)
- Windows 10/11 (primary target for BD chambers)

## Quick start

```bash
cd apps/desktop
npm install
npm run dev
```

Opens the **Rx workbench** from `app-templates/frontend/clinical-os-doctor`.

### Useful variants

```bash
# Login screen
$env:CLINICAL_OS_ENTRY="login"; npm run start

# Point at a local web app (Next/Vite later)
$env:CLINICAL_OS_URL="http://localhost:3000"; npm run start
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Compile TypeScript + launch Electron |
| `npm run typecheck` | Type-check only |
| `npm run pack` | Unpackaged build into `release/` |
| `npm run dist:win` | Windows NSIS installer |

## Architecture (Phase 0)

```
src/
  main/       Electron main process (window, menu, IPC, paths)
  preload/    Safe bridge → window.clinicalOSDesktop
  shared/     IPC channel names + types
```

Bundled UIs (dev from repo; packaged under `resources/ui/`):

| Surface | Source | Menu |
|---|---|---|
| Doctor | `app-templates/frontend/clinical-os-doctor` | **Doctor** |
| Admin | `apps/web-admin/dist` | **Panels → Admin** |
| Assistant | `apps/web-assistant/dist` | **Panels → Assistant** |
| Patient | `apps/web-patient/dist` | **Panels → Patient** |
| Pharmacy | `apps/web-pharmacy/dist` | **Panels → Pharmacy** |

`npm run dev` builds all panel Vite apps, then launches Electron.  
`npm run dev:main` skips panel rebuilds (use when `dist/` already exists).

Renderer API (`window.clinicalOSDesktop`):

- `getAppInfo()` — version / platform
- `getDataPath()` — offline store root under userData
- `getSyncStatus()` / `reportSyncStatus()` — sync engine bridge
- `print(options?)` — native print dialog
- `openExternal(url)` — http(s) only

Local data folders (created on boot):

`%APPDATA%/clinical-os-desktop/clinical-os/{db,cache,outbox}`

Panels call the API at `CLINICAL_OS_API_URL` (default `http://localhost:3001`).

## Doctor React/Vite (default)

```bash
npm run build --prefix ../web-doctor
npm run build:main && npm start
# Hot reload:
#   ../web-doctor npm run dev
#   npm run start:doctor-vite
# Legacy HTML prototype:
#   npm run start:doctor-html
```

## Auto-update

Packaged builds check the API-hosted feed (`electron-updater` → `{API}/updates/desktop`). Publish with:

```powershell
powershell -File ../../scripts/publish-desktop-update.ps1 -Version 0.1.1
```

Or Super Admin → Releases → upload `ClinicalOS-Setup-*.exe` + `latest.yml`. Optional override: `CLINICAL_OS_UPDATE_URL`. Quiet background checks (hourly + on wake); toast to restart or install on quit. Help → **Check for updates…** still works. Dev builds disable updates unless `CLINICAL_OS_UPDATE_FORCE=1`. See `docs/DESKTOP_UPDATE_FEED.md`.

## Next development steps

1. Live SMS/OTP credentials + clinic-day acceptance (deferred human/ops)
2. Production `PUBLIC_API_URL` + ship first field installers

See root `DEVELOPMENT_PLAN.md` for product scope.
