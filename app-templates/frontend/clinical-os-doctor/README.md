# Clinical OS — Doctor frontend

Official chamber UI for the desktop/web doctor client.

| Page | Purpose |
|---|---|
| `login.html` | BMDC / OTP sign-in (demo OTP `123456`) |
| `workbench.html` | Single-screen Rx composer + Phase A/B speed UI (chips, templates, autocomplete, partial re-Rx) |
| `patients.html` | Master patient registry + search |
| `queue.html` | Today's serial queue with vitals |

## Drug formulary (DGDA)

Workbench search loads the shared pack:

- `data/dgda-drugs.js` (~50k human-use medicines from Bangladesh DGDA)
- `drug-kb.js` — ranked brand/generic/DAR search helpers

Default filter is **Allopathic**; switch system in the Medications panel for Ayurvedic / Herbal / Homeopathic / Unani.

Regenerate from Excel:

```bash
python scripts/import-dgda-medicines.py
```

## Speed UI (Phase A)

Workbench reduces typing via:

- **Chronic chips** — one click from the patient panel
- **★ Favorites / recent** brands above drug search (prefs in `localStorage`)
- **Last-used** dose / freq / days / instruction remembered per drug
- **Freq / days / instruction chips** on each med line
- **Advice EN+BN pairs** and **follow-up** chips (৭ / ১৪ দিন / ১ মাস)
- **Inline CDSS** override (`Y` / `Esc`) instead of browser `confirm()`
- After **Sign**, auto-advance to the next queue patient

## Templates & partial re-Rx (Phase B)

- **Visit templates** (URI, DM follow-up, HTN, GERD, allergic rhinitis, asthma flare) seed complaint, diagnosis, advice EN/BN, follow-up, and med pack (`rx-templates.js`)
- **Complaint / diagnosis autocomplete** from seed phrases + doctor’s signed history (`clinicalos.doctor.prefs.v1`)
- **Partial re-Rx** — prior Rx “Pick lines” / “Re-Rx last” opens checkboxes so only selected meds load

## Keyboard path (Phase C)

Stay on the workbench without full page reloads:

| Shortcut | Action |
|---|---|
| `/` | Focus drug search |
| `Ctrl+K` | Patient picker overlay |
| `Ctrl+Q` | Queue picker overlay |
| `N` / `J` | Next active queue patient |
| `P` / `K` | Previous queue patient |
| `1`–`6` | Apply visit template by index |
| `Ctrl+Enter` | Sign & print |
| `Y` / `Esc` | CDSS override / dismiss |
| `?` | Shortcut cheat sheet + Phase D metrics |

## Bilingual pad · chamber · share · metrics

- **Pad language `Bilingual`** prints EN + BN labels, advice, and med instructions (`meta.locale: both`)
- **Chamber** select in the header switches active chamber (queue/pad branding follow it)
- **Share** after sign (or Share button): API → patient link + QR; local demo → verify-code honesty (patient app needs API token). Next patient loads when share closes.
- **Phase D metrics**: local open→sign timing, keystrokes, reuse rate — open `?` → metrics box
- **CDSS**: penicillin / NSAID / sulfa tags on API + local hits; partial re-Rx re-checks allergies
- Demo formulary search stays **local** until JWT login (ranked PG search only when authed)

## Demo database

`demo-db.js` seeds a local clinical store (localStorage) with:

- 1 doctor + 2 chambers
- 12 patients (allergies, chronic conditions, Bangla names)
- Small demo drug aliases for sample prescriptions
- Today's queue (serials 44–52)
- Draft + signed prescriptions

Live drug search uses the DGDA pack when loaded; demo aliases remain for sample Rx lines.

Reset anytime: **Patients → Reset demo data** or **Login → Load demo session**.

## Scripts

- `shared.css` — clinical design system (Noto Sans + Noto Sans Bengali, safety colors)
- `app.js` — chrome, toasts, keyboard helpers
- `demo-db.js` — seed + query helpers
- `drug-kb.js` — DGDA formulary API

Open via desktop app (`apps/desktop` → `npm run dev`) or any HTML file in a browser.
