# Desktop update feed (electron-updater)

The doctor desktop app uses **electron-updater** with a generic HTTP feed.

## What is already implemented

- `apps/desktop` checks for updates when packaged
- Env: `CLINICAL_OS_UPDATE_URL` (see `.env.example`)
- Packaging: `npm run dist:win` in `apps/desktop` produces NSIS installer + `latest.yml`

## What you must host (ops)

1. Build a release:

```powershell
cd apps\desktop
npm ci
npm run dist:win
```

2. Upload these files from `apps/desktop/dist/` (or `release/`) to your feed folder:

- `latest.yml`
- the `.exe` installer named in `latest.yml`
- blockmap if present

3. Set the public base URL (no trailing file name):

```env
CLINICAL_OS_UPDATE_URL=https://updates.example.com/clinical-os/desktop
```

4. Ship that env with the installer channel / clinic machines.

Until the feed URL is published, auto-update stays idle (expected). Live SMS/OTP is a separate ops step (`AUTH_OTP_MODE=live` + provider credentials).
