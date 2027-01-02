# Production deployment to-do list

Last updated: 2027-01-02. The save, follow-up and desk rules need the API, panels and a desktop release together. PR 35 adds migrations `20270101100000_long_term_medicines` and `20270101110000_advanced_reports_plans` and needs the API deployed before the panels. Clinic essentials adds seven migrations (`20261231100000_patient_birth` through `20261231160000_receipt_designs`) and needs the API deployed with the doctor and assistant panels. A doctor must check the vaccine schedule before clinics use immunisation due dates. Doctors now open and sync only their own patients, today's serials in their chambers, and a patient they have an open draft for. Every doctor gets a default print profile named after their chamber. The new logo is in the doctor header, the doctor and admin logins, the browser tab and the desktop icon; a Windows desktop release is needed for the new installer and window icon. Voice find-by-phone still finds a patient the doctor can open even when patient search lists only their own. Desktop medicine Mic and Helper now use only `gemma4:e4b` on the same Ollama as the Bangla voice assistant, and reuse that model if it is already on the PC. After Gemma is ready, desktop removes a leftover `qwen3:4b-instruct`. A desktop release also needs the current medicine sidecar, which maps known misheard brands and replaces an older sidecar still left running. Bundled Python must carry the Whisper packages itself, with user-profile packages ignored. The Bangla voice assistant adds migration `20261230210000_voice_memory` and the optional `apps/voice-service`. It is used only on the doctor and assistant panels. The doctor panel voice actions, including opening a prescription, the Queue tab, adding, changing and removing Rx editor lines, custom lists and specialty forms, need the updated API, voice service and doctor panel together. Announcement start and stop, clinic words that must not be rewritten as medicine names, and the same pause and resume reading on the assistant panel, need the updated API with those panels.

This is the single source of truth for production deployment tasks. Add tasks whenever a change needs a production action. Move a pending task to **Completed** only after verifying it on the production server, and record the date, deployed commit, and evidence. Never store secrets here.

## Pending for the next production deployment

### First-login setup and specialty templates

- [ ] Apply migration `20270102100000_doctor_onboarding` (`npx prisma migrate deploy`) and run `npx prisma generate` before starting the new API. Doctors who exist already are marked as done, so only new doctors see the setup.
- [ ] Seed the database to load the 48 ready-made templates. Docker seeds on every API start; otherwise run `npm run prisma:seed` in `apps/api`.
- [ ] Have doctors review the templates in `apps/api/prisma/presets/top/*.json` (`groups`) before launch. They hold no medicines or doses. A seed never changes a template that is already in the database: correct those in Admin, Clinical presets.
- [ ] Deploy the API before the doctor panel and the Windows desktop release. With an older API the setup does not open by itself.
- [ ] Sections of another specialty (physiotherapy, eye glass, diet chart) are now hidden even for doctors who had turned them on. Check doctors' specialties first, as below.

### My items, custom sections and specialty forms

- [ ] No migration. Deploy the API before the doctor panel and the Windows desktop release: an older API refuses these items, so they would not sync.
- [ ] The same order matters for My items: an older API drops the order and hiding of terms and notes.
- [ ] Before release, check the specialty of every doctor account (`SELECT DISTINCT specialty FROM users WHERE role = 'DOCTOR'`). Presets and templates of other specialties are no longer shown, so a doctor with a blank or unknown specialty gets only the general lists.

### Save, follow-up and desk rules

No migration or new packages.

- [ ] Deploy the API, the doctor, assistant and store panels, and publish a new Windows desktop release.
- [ ] Make a test SSLCommerz payment from the desktop store window and confirm the result returns to the store.
- [ ] Tell assistants that the visit fee must now be typed for each walk-in patient, and that admin accounts can no longer use the assistant desk.

### Reliability fixes

No migration or new packages.

- [ ] Deploy the API, the doctor and assistant panels, and publish a new Windows desktop release.
- [ ] Doctors who uploaded a signature under a different name than their profile name must upload it again, because signatures are now kept per doctor.
- [ ] Check that the waiting-room screen, library links and billing checkout still open from the desktop app.

### Disease-control log, advanced reports and vaccination — PR 35

- [ ] Publish the doctor panel and a new Windows desktop release for the Done button in the section panel header and the `tab` / `cap` dose units. No migration or API change is needed for these two.
- [ ] Apply migration `20270101100000_long_term_medicines` (`npx prisma migrate deploy`) and run `npx prisma generate` before starting the new API.
- [ ] Deploy the API before or together with the doctor panel, and publish a new Windows desktop release. An older API answers the new tab with an error; the rest of the panel keeps working.
- [ ] Apply migration `20270101110000_advanced_reports_plans`: it turns Advanced reports on for Pro and Clinic Plus and off for every other plan, custom plans included. Then check each plan in Admin and tick "Advanced reports" where it is sold.
- [ ] Publish the admin panel and the store with the API, so the new switch can be changed and is listed. Save plans only from the new admin panel.

### Clinic essentials — PR 34

- [ ] Apply migrations `20261231100000_patient_birth`, `20261231110000_patient_contact`, `20261231120000_patient_searches`, `20261231130000_dental_work`, `20261231140000_patient_vaccines`, `20261231150000_test_baselines` and `20261231160000_receipt_designs` (`npx prisma migrate deploy`) and run `npx prisma generate` before starting the new API.
- [ ] Deploy the API with the doctor and assistant panels together. Older apps that still send only `ageYears` keep working; the new age box, finder, export, dental dues, immunisation, stickers, snap-to-attachments, route and quantity, next-visit tests, and receipt design need the new panels.
- [ ] Have a doctor check and sign `docs/VACCINE_REVIEW.md` (the schedule in `apps/web-doctor/src/patients/vaccines/schedule.ts`) before clinics use immunisation due dates.
- [ ] Publish a new Windows desktop release so desktop doctor and assistant panels get the same screens.

### Doctor patients, default print profile and logo

No database migration and no new packages. Patients already saved on a doctor's computer by earlier syncs are not removed; only new ones stop arriving.

- [ ] Deploy the API and the doctor panel together. A doctor then sees only their own patients on the Patients list and in search, can still open today's serials and open drafts, and gets a default print profile named after the chamber. Publish the admin panel for the new login logo.
- [ ] Publish a new Windows desktop release so the installer, window and taskbar use the new Clinical OS icon. The current desktop source already points at `apps/desktop/resources/icon.png`.

### Desktop local model — Gemma only

No database migration. Older desktop builds keep the previous local model until they are updated.

- [ ] Publish a new Windows desktop release so medicine Mic and Helper use only `gemma4:e4b`. Store builds that bundle a model should ship Gemma. A PC that already has Gemma for the voice assistant must reuse that copy. After Gemma is ready, the desktop release removes a leftover `qwen3:4b-instruct`. The same release must carry the current medicine sidecar, so an older sidecar is replaced. Prepare the runtime with `scripts/prepare-desktop-runtime.ps1` so Whisper packages are installed into `runtime/python` and the desktop starts that Python with user-profile packages ignored.

### Bangla voice assistant — `feat/bangla-voice-assistant`

- [ ] Apply migration `20261230210000_voice_memory` before starting the new API.
- [ ] For browser users, run `apps/voice-service/server.py` (Python 3.12, `requirements.txt`, Ollama, `setup_models.py`, about 7 GB of models, GPU recommended) as a supervised service. There is no Docker image for it yet. Without it only desktops with local models show the assistant.
- [ ] Set `VOICE_SERVICE_URL` and `VOICE_SERVICE_TOKEN` (16+ characters) on the API and the same token on the service. Keep the service and Ollama on a private network.
- [ ] Allow a proxy timeout of at least 120 seconds for `/voice/turn` while the model warms up.
- [ ] Leave `VOICE_SERVER_WAKE` off unless the server can take every sentence heard in clinics.
- [ ] Publish the doctor and assistant panels over HTTPS (the microphone needs it) and a Windows desktop release. Deploy the API, voice service and those panels from the same commit: the doctor assistant now opens pages, adds a chamber, opens a patient's prescription, runs the Queue tab (call again, not here, put back, order, visit type, pronunciation, announcement, live screen, setup, and adding a patient when the assistant is away), and can add, change or remove Advice, chief complaint, history, custom list and specialty-form lines, including when no patient is selected. Restart the voice service after `commands.json` changes. An older panel ignores those screen actions. Asking Spondon to show a prayer break on the screen needs this API, because an older API can treat the sentence as ordinary talk. Ending that break, or an emergency or late announcement, also needs this API, because an older API can start the announcement again. An older API can also rewrite clinic words such as `প্রিভিউ` and `আসেনি` as medicine names and then miss the command. An older API can pause visits when the doctor only says a break is running, resume the queue when asked to close the preview, or write a visit follow-up as a pad line. Do not ship the assistant button on the admin panel.
- [ ] Check that the model credits show in the assistant panel, and mention voice processing in the privacy terms.

### Natural Bangla queue voice

No migration or seed is needed. An older API still works with the new panel, using the device's voices.

- [ ] Run `npm ci` for the API: it has a new package, `msedge-tts`.
- [ ] Deploy `apps/api/assets/names` with the API (the Docker image copies it). Elsewhere, start the API in `apps/api` or set `QUEUE_NAMES_DIR`.
- [ ] Allow outbound HTTPS from the API server to `speech.platform.bing.com` and `translate.google.com`.
- [ ] Decide whether call text with patient names may go to these free, unofficial voice services. They are on by default; set `QUEUE_VOICE=off` to keep calls on the device, and mention the service in the privacy terms if it stays on.
- [ ] Publish the doctor panel and a Windows desktop release.
- [ ] On the production server, play a test call in Queue → Setup. Some hosting providers' addresses are refused by the Edge service; check the API log for `queue voice:` warnings.

### Company staff desk — `feat/company-staff-admin`

- [ ] Apply migration `20261230120000_company_staff` (new company roles, doctor journey, calls, and tickets). The Docker entrypoint runs `npx prisma migrate deploy`. For a non-Docker deployment, run that in `apps/api` before starting the new API.
- [ ] Create the real Sales, Agent, Call center, Support, Analytics, and Billing accounts from Admin → Company staff. Do not put those people on the clinic ADMIN role.
- [ ] Rebuild and publish the admin panel and the API together. Store clinic register accepts an optional referral code.
- [ ] Confirm a sales login cannot open Users or Chambers, and a doctor login still opens the clinic app after a journey status change.

### Admin panel help — `feat/admin-ux-help`

- [ ] Rebuild and publish the admin panel so the grouped menu, page **i** buttons, and plain company labels are live. This change has no database migration.
- [ ] Rebuild and publish the admin panel again so everyday page names, the Dashboard **Do this next** list, role-only menus, and whole-panel **EN / বাংলা** are live. No database migration.
- [ ] Rebuild and publish the admin panel so the login screen uses the doctor-style split layout, with **EN / বাংলা** in the sign-in card header. No database migration.
- [ ] Rebuild and publish the admin panel and the API so modal forms have proper spacing, Analytics uses summary cards, and the activity log cleanup runs. No database migration. Leave `AUDIT_RETENTION` unset so cleanup stays on.
- [ ] Rebuild and publish the admin panel so company pages keep space above the search box and Upload preset lists has a visible border. No database migration.


### Redis, live updates and sessions — [PR #25](https://github.com/Zis-an/prescription-software/pull/25) and cache fixes (`7ee2adc`)

- [ ] Apply all pending database migrations, including `20261228120000_assistant_presence`, `20261228180000_sessions` and `20261228190000_cache_revisions`. The Docker entrypoint `apps/api/docker-entrypoint.sh` runs `npx prisma migrate deploy` automatically. For a non-Docker deployment, run `npx prisma migrate deploy` in `apps/api` before starting the new API. Verify with `npx prisma migrate status`.
- [ ] Verify that the `cache_revisions` table and its triggers exist.
- [ ] Start Redis 7 and set `REDIS_URL`. Redis is required in production. Use a strong `REDIS_PASSWORD`, keep Redis private, and set a memory limit with `noeviction` (see `docker-compose.yml`).
- [ ] Keep Redis caching enabled: leave `REDIS_CACHE_ENABLED` unset or set it to `1`. If several environments share one Redis server, give each a distinct `REDIS_CACHE_NAMESPACE`.
- [ ] Apply the updated `infra/nginx/web-app.conf.example` to the production web server for all six panels: doctor, assistant, admin, patient, pharmacy and store. Preserve each server's actual domain, root and upstream. HTML must return `Cache-Control: no-store, must-revalidate`; hashed `/assets/` files are cached permanently, and missing assets return 404.
- [ ] If the scaled Nginx setup is used, apply the updated `infra/nginx/nginx.scale.conf` (`proxy_buffering off`, `proxy_read_timeout 75s`).
- [ ] Run `nginx -t`, then reload Nginx. If a CDN is in front of the panels, purge old HTML once and make sure the CDN respects the new cache headers.
- [ ] Build and publish all six web panels from the release commit so they include the update notice. For panels served with the API under `/api`, build with `VITE_API_URL=/api`.
- [ ] Publish a new Windows desktop release so desktop users receive the layout and catalog update changes (see `docs/DESKTOP_UPDATE_FEED.md`).

### Prescription editor — [PR #26](https://github.com/Zis-an/prescription-software/pull/26)

This PR adds no database migration of its own.

- [ ] Load the new preset terms by seeding the database. Docker seeds on every API start; check the logs for seeding errors or a skipped seed. For a non-Docker deployment, run `npm run prisma:seed` in `apps/api` (or `npx prisma db seed`).
- [ ] Print a prescription with eye glass, physiotherapy, diet and vaccination items.
- [ ] Deploy the API before the doctor panel: an older API drops the Vaccination section of a prescription and does not record the given doses.
- [ ] Add findings on the dental chart, save, and reopen the prescription.
- [ ] Search and add items in a few prescription sections, including with the mic.

### Patient records, barcode scan and reports — `feat/patient-records-reports`

- [ ] Apply the migrations `20261228100000_patient_records` (numbers every existing patient and adds the attachment and certificate tables) and `20261229100000_patient_delete`. The migration step above covers both.
- [ ] Keep patient attachments on permanent storage. `docker-compose.yml` keeps them in `apps/api/uploads`; elsewhere set `ATTACHMENT_UPLOAD_DIR` to a permanent folder the API can write to. The same goes for waiting-room videos (`SCREEN_VIDEO_DIR`, up to 2 GB per chamber).
- [ ] If the scaled setup (`docker-compose.scale.yml`) is used, first give all API servers one shared attachment folder. It has none now, so a file uploaded to one server is missing on the other and is lost when the container is recreated.
- [ ] Add the attachment folder to the backups, together with the database.
- [ ] Over HTTPS, scan a printed patient barcode with a phone camera and with a USB scanner. Browsers block the camera without HTTPS.
- [ ] In Admin, add a sponsor's brands and check that they come first in a doctor's medicine search.
- [ ] Upload an attachment, print a certificate, and delete a test patient; check that the patient's prescription is still in the database.
- [ ] After that delete, confirm the patient is gone from search, the queue, appointments and the prescription list, including on a second computer after it syncs.

### Pictures in On examination — `feat/clinical-diagrams`

No migration, seed or setting is needed. Deploy the API with the doctor panel: its list of patient-only forms has a new entry and it accepts more fields per form.

- [ ] Have a doctor check the 27 new pictures and their labels before clinics use them, above all the dermatomes, brain and pregnancy.
- [ ] Print a prescription with 15 or more medicines on the clinic's own pad and on blank paper: 2 or more pages, each with header, patient, page number and footer in place, and no empty page at the end. On a pad, load enough pads.
- [ ] Add a picture with two marks, print it on the clinic's own A5 or A4 pad, save, and reopen the prescription.

### Booked serials, drag ordering and POS receipts — [PR #32](https://github.com/Zis-an/prescription-software/pull/32)

- [ ] Run migration `20261230100000_booked_serials` (`npx prisma migrate deploy`) and deploy the API before the doctor and assistant panels.
- [ ] Rebuild and publish the doctor and assistant panels and a new Windows desktop release. The Bluetooth printer chooser needs the new desktop build.
- [ ] Serve the panels over HTTPS so Bluetooth printing works in Chrome and Edge. If a proxy adds `Permissions-Policy` or `Content-Security-Policy`, allow Bluetooth and `data:` images.
- [ ] Book, move and cancel a test appointment and confirm its serial follows on the queue.
- [ ] Print a receipt on the clinic's real POS printer, including a Bangla name, from the desktop app and from the browser.

### Prescription drafts across devices

- [ ] Run migration `20261230170000_rx_drafts` (`npx prisma migrate deploy`) and deploy the API before the doctor panel and desktop build.
- [ ] Save a draft on the desktop app and confirm it appears for the same doctor in the web panel.
- [ ] Write a draft offline, reconnect, and confirm it appears on another device.

### System bug fixes, second round — sync, sign-in, drafts, company desk

No migration. Deploy the API before the doctor panel, so held offline prescriptions are marked `held` and kept.

- [ ] Rebuild and publish the API, then the doctor, admin, and assistant panels and the desktop build.
- [ ] Check for accounts that share one mobile number in different spellings (`01…` and `+8801…`) or one email in different letter case, and merge or correct them.
- [ ] Sign in with a local `01…` number and with an email in capitals.
- [ ] Save a prescription offline, reconnect, and confirm it reaches the server and the serial is done.
- [ ] As a sales user, confirm the Calls due count matches Today's calls.

### System bug fixes — drafts, clinic login, locks, billing, PDF

No migration. Rebuild the API, then the doctor, admin, and store panels. The API Docker image is `node:20.19-alpine`. A host Node older than 20.19 cannot load `fontkit` 3.

- [ ] Rebuild and publish the API, doctor panel, admin panel, and store panel together.
- [ ] Confirm a doctor created from Admin Users can sign in, and that a doctor with no clinic on the account is repaired at login.
- [ ] Confirm Company billing opens for platform Admin and Billing, and that a held payment can be approved there.
- [ ] Save a prescription as PDF when the print profile uses a remote logo that does not send CORS headers: the PDF still downloads, without that picture.

### Rx editor front and Save as PDF — `feat/rx-editor-front-ui`

No migration or seed is needed. Deploy the API before the doctor panel: an older API refuses the new queue request.

- [ ] Run `npm ci` for the API: it has two new packages, `pdfkit` and `fontkit`.
- [ ] Deploy the folder `apps/api/assets/fonts` with the API (the Docker image copies it). Elsewhere, start the API in `apps/api` or set `PRINT_FONT_DIR` to the folder.
- [ ] Save a Bangla prescription as PDF and compare it with its print preview.
- [ ] Print once with the header left out and "Keep the space" ticked, on the clinic's own paper.
- [ ] Open the waiting-room screen, click it once, play a video and press Call next: the video goes quiet, and the current and the next patient are read only there.

### Search from one letter — `feat/rx-search`

No migration. Publish the API and the doctor panel together so medicine matching stays the same on both.

- [ ] Search a rival brand of a bound generic and confirm the bound brand stays first, including when the doctor's computer already has the catalogue.
- [ ] Search a medicine by one letter, by a word inside the name, and by strength.

### Per-doctor spotlights

This change adds no database migration. The existing spotlight is carried over automatically. If it was shown to all doctors, it arrives turned off with no doctors assigned, because there is no longer a default spotlight.

- [ ] Deploy the API before the admin and doctor web panels.
- [ ] Make sure the spotlight upload folder (`SPONSOR_UPLOAD_DIR`, default `apps/api/uploads/sponsor`) is on persistent storage. New images go in its `items/` subfolder.
- [ ] Check that the previous spotlight appears in Admin → Pharma bind. If it is off with no doctors, assign doctors and turn it on. Add a second spotlight for another doctor and confirm each doctor sees only their own below the Rx editor and on the login screen after signing out. A new device and an unassigned doctor must see none.
- [ ] Publish a new Windows desktop release. Older desktop builds show per-doctor spotlights in the Rx editor, but their login screen shows no spotlight.

### Search blocklist and offline Max Rx lines

This change adds no database migration.

- [ ] Before deploying, note the current blocklist and Max Rx lines. The old seed script resets both on every API start, so re-enter them in Admin → Super controls if they were lost.
- [ ] Deploy the API first and replace every old API instance. An old instance that saves controls drops the new blocklist types and spotlights.
- [ ] Rebuild and publish the admin and doctor web panels, and publish a new Windows desktop release. Older doctor builds only get the server-side search filter and the sync-time line limit.
- [ ] In Admin → Super controls, check that earlier blocklist terms are still listed. Block a test generic, confirm a doctor cannot add it (also offline), then remove it.
- [ ] Restart the API once and confirm the blocklist and Max Rx lines are unchanged.
- [ ] Publish the admin panel so Super controls → Doctor features lists patient registration, queue, and offline sync, and those switches stay in step with Clinic ops.
- [ ] Deploy the API before the admin, doctor, and assistant panels. Existing plans without the new feature keys stay on, because a missing plan key is treated as on. After deploy, open Admin → Super controls and confirm Doctor features, Clinic ops, and the clinic/doctor lock section save, then turn a test lock off and on again.
- [ ] Publish the doctor and assistant panels, and a Windows desktop release, so locked appointments, accounts, queue display, specialty sections, and templates hide or refuse the action.
- [ ] Deploy the API, then restart it once so it creates the Free plan and writes any missing feature keys onto existing plans. Confirm Admin → Plans lists Free and that each plan edit form shows all 26 features.
- [ ] Publish the store and doctor panels. Register a test doctor and choose a paid plan; confirm that plan is assigned and checkout starts. Register another test doctor with no plan and a clinic name other than Default chamber; confirm the clinic is ACTIVE on the Free tour, prescriptions cannot be signed, and the chamber is named Default chamber. Rename that chamber, then remove both test clinics.
- [ ] Publish the admin panel, then open Admin → Subscriptions and confirm the clinic and payment tables filter by search, status, plan, and payment. Do not reseed production just to add the local demo clinics.
- [ ] Publish the admin panel, then open Admin → Super controls and confirm each section shows an i button instead of a How to use paragraph. Open one i button in English and one after switching to বাংলা.
- [ ] Deploy the API, then restart it once so stored plans drop their doctor and assistant caps. Publish the admin, store, and doctor panels. Confirm Admin → Plans has no doctor or assistant limit, the store and Clinic plan pages list features only, and a clinic can add another doctor after the old plan seat count.
- [ ] Publish the admin panel, then open Admin → Plans → Edit plan and confirm the Store listing checkbox has a caption explaining that it shows or hides the plan in the store.
- [ ] Publish the admin panel, then open Admin → Super controls → One clinic or one doctor. Search a clinic by name, switch to One doctor, and search a doctor by name. Confirm the feature boxes follow the picked clinic or doctor.
- [ ] Deploy the API before the admin panel. Open Admin → Chambers and confirm each Default chamber shows its clinic and doctor. Open Login code help and confirm it starts on Active codes. Open a Default chamber, confirm its clinic and doctor, and open Edit in a modal without saving. Open Print profile and confirm it opens in a modal. Open Doctor library, search an article, and open Edit in a modal without saving. Open Clinical presets → Details and confirm it opens in a modal. Open Audit and search a person name. Open Users, open Password for a test account and cancel without saving, and open Chambers and cancel without saving. Open Sync conflicts, switch Status to All, and confirm a closed case shows Closed and Reopen.

### Admin-managed print profiles and Super controls autosave

These changes add no database migration.

- [ ] Run `npm ci` in `apps/web-admin` (new dependencies) and build it from the full repository checkout, because the admin build includes `apps/web-doctor/src/print-profiles`.
- [ ] Deploy the API before the admin web panel, then rebuild and publish the admin and doctor web panels. Confirm the admin build succeeds. `print-admin.html` must be served with the admin panel and allowed in a same-origin frame (no `X-Frame-Options: DENY` or `frame-ancestors 'none'` on it).
- [ ] In Admin → Chambers → **Print profile**, create a profile for a test doctor and confirm that doctor sees it in their app.
- [ ] Change one Super controls setting and confirm it saves without a Save button.
- [ ] Publish a new Windows desktop release. Older desktop builds print admin-made layouts but ignore a signature that an admin saved in the profile, and saving the profile there removes that signature.

### Earlier one-time data task

- [ ] Check whether `scripts/fill-past-notes.mjs` has already been applied in production. If not, run it without arguments to preview, then with `--apply` to write (see `docs/DEVELOPER.md`).

### Remaining go-live checks from `docs/REDIS_PLAN.md`

- [ ] Each web app is served over HTTPS with the API under `/api`; HTTP/2 is enabled where HTTPS ends.
- [ ] `CORS_ORIGINS` lists the real app addresses and is not `*`.
- [ ] The server has a real `JWT_SECRET` and `REDIS_PASSWORD`. Preserve existing production secrets unless a rotation is intended.
- [ ] `TRUST_PROXY_HOPS` equals the number of proxies.
- [ ] Choose `SMS_DAILY_LIMIT` (2000 a day unless set).
- [ ] Test payment retry against the SSLCommerz sandbox.
- [ ] Test the Windows desktop app: sign in, make offline changes, reconnect, and confirm they sync.

### Deferred acceptance

- [ ] A non-tech reviewer runs and ticks `docs/DEMO_CLINIC_DAY.md`. Zisan will schedule this; do not block other engineering work on it.
- [ ] Configure live SMS/WhatsApp credit and `AUTH_OTP_MODE=live` together with the clinic-day acceptance.

## Every production deployment

### Before

1. Read this list and review changes since the last production deployment, including merged PRs. Add any missing tasks.
2. Tell Zisan the pending tasks.
3. Deploy from the latest `main`, unless Zisan specifies another release.
4. Run the relevant tests and builds.
5. Back up the production PostgreSQL database and the current Nginx configuration. Record the currently deployed commit and keep the previous API and web builds for rollback.

### During

1. Install dependencies and build the API and panels.
2. Apply database migrations before serving traffic with the new API.
3. Deploy the API, then the web panels, then any required desktop release.
4. Complete the pending tasks above.

### After

1. Check `/health` and `/ready`. `/ready` should report the database and Redis as available and include cache statistics.
2. Check API logs for migration, seeding, Redis or cache errors.
3. Check response headers on every panel and on `/content-version` (`Cache-Control: no-store` for the API).
4. Check login, patient and prescription access, and live updates.
5. Change a non-sensitive shared setting or plan and confirm the affected panels show the new value. Restore the original value if it was only a test.
6. Confirm an already open web panel shows the reload notice after a new web deployment.
7. Move verified tasks to **Completed**, add the deployment to the history, and tell Zisan what remains.

## If Redis caching causes a problem

Set `REDIS_CACHE_ENABLED=0` on every API server and recreate or restart the API so it picks up the change. With Docker Compose, recreate the containers (`docker compose up -d`); a plain restart does not reload `.env`. The API then reads PostgreSQL directly, while Redis continues to handle live updates, login codes and limits. To re-enable caching, remove the variable or set it to `1` and recreate or restart the API.

Do not flush the entire Redis database: it also holds login codes, rate limits and background jobs.

## Completed

_No production tasks have been verified as completed yet._

## Deployment history

| Date | Commit | Result |
|---|---|---|
| — | — | No production deployment recorded yet. |
