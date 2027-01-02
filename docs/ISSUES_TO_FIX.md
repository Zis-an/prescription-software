# Issues to fix

Issues found while reviewing the app. We collect them here first, then fix them together on a new branch.

Status: **Open** (not started), **Fixing**, **Fixed**.

| # | Issue | Area | Status | Confirmed in the app |
|---|---|---|---|---|
| 1 | Opening a draft from the Drafts list uses the wrong ID | Prescription editor, drafts | Fixed, to test in the app | No, found by reading the code |
| 2 | No follow-up reminder SMS | Messages | Open, needs a decision | Not applicable, missing feature |
| 3 | The past-prescriptions script fills only notes and remarks | Suggestions | Open, needs a decision | No, found by reading the code |
| 4 | Custom sections and specialty fields do not learn or suggest | Suggestions | Fixed, to test in the app | No, found by reading the code |
| 5 | My items should show every preset, template and medicine, and let the doctor order them | My items | Fixed, to test in the app | Not applicable, new request |
| 6 | First-login setup, strict specialty sections, and ready-made templates | Onboarding, templates | Fixed, to test in the app | Physiotherapy names in Treatment plan: found by reading the code |

---

## 1. Opening a draft from the Drafts list uses the wrong ID

**Found:** 2027-01-02
**Where:** `openDraft` in `apps/web-doctor/src/editor/visit/actions.ts` (lines 231-253)

### Cause

`openDraft` uses the draft's ID (`d.id`) in two places that need the patient's ID (`d.patient.id`). New drafts have their own ID, so one patient can have several.

```ts
if (visit.patient?.id === d.id) {
...
const fresh = await api.getPatient(d.id).catch(() => null);
```

### Expected effect

1. **The draft's patient is already open:** the dialog closes, but the draft does not open and no error is shown. The draft is not deleted, but it can look lost.
2. **The draft's patient is not open:** the draft opens, but the patient lookup fails. Unless the patient is in today's queue, the app uses the patient details saved inside the draft. Newer changes, such as allergies, may be missing, and the safety check on save uses this patient record.

### Proposed fix

```ts
if (visit.patient?.id === d.patient.id) {
...
const fresh = await api.getPatient(d.patient.id).catch(() => null);
```

### To check

- [ ] Reproduce both cases before the fix.
- [ ] Open a second draft of the patient already on screen: it appears on the pad, and the earlier writing is kept as another draft.
- [ ] Open a draft of a patient who is not in today's queue, after changing their allergies: the new allergies are used.
- [ ] Open a draft while offline: it still opens with the saved patient details.

---

## 2. No follow-up reminder SMS

**Found:** 2027-01-02, comparing with the DigitalRx scheduled jobs

DigitalRx runs a daily job that texts patients before their follow-up visit. Clinical OS books the follow-up when the prescription is saved, but sends no reminder.

**To decide first** (also open in `REDIS_PLAN.md`, decision 4, and `GAP_PLAN.md`, item 6): which SMS company, who pays, how many days before, and whether each doctor can turn it off.

**If we build it:**

- [ ] Skip cancelled appointments and deleted patients.
- [ ] Record each reminder, so a restart or a second server never sends it twice.
- [ ] Count it against the SMS limit and keep a log with its status.

---

## 3. The past-prescriptions script fills only notes and remarks

**Found:** 2027-01-02, comparing with the DigitalRx `sync` job
**Where:** `scripts/fill-past-notes.mjs` and `apps/web-doctor/src/doctorData/pastNotes.ts`

New saves teach terms, notes, remarks, medicines and doses. The script for older prescriptions fills only item notes and medicine remarks. Use of terms and medicines, and usual doses, is not rebuilt from them.

**To decide:** whether any doctor has enough older prescriptions for this to matter. If so, extend the script. It stays a one-time script, not a daily job.

- [ ] Check whether the script has been run in production (also in `PRODUCTION_TODO.md`).

---

## 4. Custom sections and specialty fields do not learn or suggest

**Found:** 2027-01-02, comparing with the DigitalRx `sync` job
**Where:** `usesIn` in `apps/web-doctor/src/doctorData/learn.ts`

Saving a prescription teaches the standard sections only. `usesIn` does not read `content.custom` or `content.specialty`, so doctors retype the same text there on every visit. The text itself is saved on the prescription correctly.

**Fixed on 2027-01-02.** Deploy the API before the doctor app: an older API refuses these items.

### 4a. Custom sections

These are the list sections a doctor adds in their print profile (Body, "+ List section"). The box on the pad (`editor/components/ProfileListCard.tsx`) is a plain input with no suggestions.

- [x] Learn each item and its note when the prescription is saved.
- [x] Suggest the doctor's own items and notes in the box, like the other sections.
- [x] The key is the section title, so chambers whose print profiles use the same title share the items. Renaming a section starts an empty list.
- [x] Allow the key on the server. `cleanKey` in `apps/api/src/doctor-items/item-input.ts` accepts only small letters and dots before the first `|`, so an ID with digits or a dash, or a Bangla title, is refused.

### 4b. Specialty fields

These are the forms for eye, ENT, cardiology, breast, gynaecology and others (`editor/sections/specialties`). They offer fixed options where there are any, but never what the doctor typed before.

- [x] Learn typed text only: text fields, and typed values in dropdowns. The fixed options are skipped. "Other" text in chip fields is not learned.
- [x] Only the fields listed in `specialties/forms/learned.ts` are learned. Facts about one patient, measurements, dates and doses are left out.
- [x] Keep suggestions separate for each form and field, for example the cardiology murmur.

### For both

- [x] Keep the current rules: no patient names or phone numbers, nothing over 200 characters, and only new items count when a prescription is corrected.
- [x] Show them in My items, so the doctor can remove one.
- [ ] Test on a second computer that the suggestions sync.
- [ ] Decide with issue 3 whether older prescriptions should fill these too.

---

## 5. My items: full list, with the doctor's own order

**Requested:** 2027-01-02
**Where:** `apps/web-doctor/src/my-items`

**Built on 2027-01-02**, after the mockup was approved: sections on the left, one section at a time. Deploy the API before the doctor app: an older API drops the order and hiding of terms.

- Order, hidden presets and template order are saved in the doctor's own items (`doctor_items`), so no migration is needed. Templates use the section `tpl`.
- The first 200 rows of a list can be dragged. Any other row can be sent to the top, also from a search.
- Medicines cannot be hidden, so the medicine list stays complete.
- Usual doses and specialty form fields are listed, but not ordered. Notes are ordered under their item.

### What is wanted

One page where the doctor sees everything the editor can suggest, and decides its order:

- the full ready-made preset list of every section
- templates and groups, ready-made and their own
- the full medicine list
- their notes, custom section items (issue 4) and anything they typed themselves
- a way to change the score or the order of each item

**Fixed rule:** a bound (sponsored) medicine always stays at the top. The doctor cannot move it, lower its score, or place another medicine above it. All other medicines can be changed.

### To build

- [x] Show each section's presets together with the doctor's own items, without repeats, marked "Ready-made" or "Mine".
- [x] Add a Templates section, with the doctor's own and the ready-made ones.
- [x] Show the whole medicine list with search, loading more rows as needed. It is too long to draw at once.
- [x] Show every bound medicine first with a lock, used or not.
- [x] Let the doctor order every section, not only medicines. Ordering a preset saves the doctor's own entry and never changes the shared preset.
- [x] Keep the place on the server: `cleanData` in `apps/api/src/doctor-items/item-input.ts` keeps `pos` for medicines, terms and notes. Templates are kept as terms.
- [x] Use the same order in the editor's suggestions, online and offline.
- [x] Keep "Go back to most used first" for each section.

### To test

- [ ] A bound medicine stays first after the doctor puts another medicine at the top, online and offline, in an empty box and in a search that concerns it.
- [ ] When a bind is removed, the medicine returns to its normal place and can be moved.
- [ ] One doctor's order does not change another doctor's list, and it syncs to their other computers.

### Decided on 2027-01-02

**Specialty.** A doctor sees only the presets, templates and sections of their own specialty, plus the general lists. Other specialties are never shown, and there is no button for them. This covers My items and the editor. What the doctor typed or saved themselves always stays, and the medicine list stays complete.

Before this change the app did not hold to it:

- Typing in a section also finds other specialties' terms, ranked last (`search` in `catalog/search.ts`).
- Templates list every specialty's groups, own specialty first (`groupsFor`).
- Physiotherapy, diet chart and eye glass start hidden for other specialties, but any doctor can turn them on in Layout (`editor/sections/layout.ts`).

- [x] Leave out other specialties in search, templates, My items and Layout.
- [x] Keep showing these sections on old prescriptions that already have them.
- [ ] Before release, check every doctor's specialty text. A blank or unknown specialty would get only the general lists.

**Hiding.** A doctor can hide a ready-made preset, with Undo. It is hidden only for that doctor, never for others, and the shared preset does not change.

- [x] Save it as the doctor's own setting and sync it to their other computers.
- [x] A hidden item stays hidden if it reaches a prescription another way, such as a template or a repeated visit.
- [x] Add a "Hidden" list, so the doctor can bring an item back later.
- [x] A bound medicine cannot be hidden.

### Score and position

They are kept separately today, in the doctor's own item (`doctor_items`):

- **Score** (`score`): rises by 1 for each saved prescription and halves after 60 days without use.
- **Position** (`data.pos`): set when the doctor moves a medicine. Use does not change it.

Order: bound medicines, then items with a position, then admin pins, then score. An item without a position is ordered by score.

DigitalRx has the score only. It goes up by 1 on each save, does not fade, can be typed in by the doctor, and -1 means hidden.

### Positions on a cleaned PC or in another chamber

Positions belong to the doctor's account, not to the PC or the chamber. They do not fade, and come back at the next login. Three cases to cover:

- [x] Changes not yet sent (offline) are lost if the PC is cleaned. Tell the doctor when changes are still waiting to sync.
- While "My items" is locked by the plan or admin, the page is closed, so the order cannot be changed there.
- [x] Fixed: on a cleaned PC, a prescription saved before the items finish loading created a local copy without the position, and that PC lost it. The position from the server is now kept.

### Medicine remarks and section notes

They follow the same rule as other items: the doctor's position first, then the score, so the most used is at the top.

The score works today. Each saved prescription adds 1 to every remark and note on it, and the lists are ordered by it. An item's own notes come before notes written for other items in the section. Remarks are one list for all medicines.

- [x] Let the doctor position remarks, and the notes of each item. The server now keeps `pos` for both (`cleanData`).
- [x] Use those positions in the editor: the remark and note menus, and the note box.
- [x] Show the number of uses beside each note in My items. Terms and remarks show it already.
- [x] Keep an item's own notes before the section's other notes, whatever their scores.
- [x] Include the notes of custom sections (issue 4).

### Confirmed with the mockup

- Position only. The doctor does not type a score; the number of uses is shown.
- ~~Doctors who already use a section outside their specialty keep it.~~ Changed on 2027-01-02, see issue 6.
- No "Not used for 60 days" label.

---

## 6. First-login setup, strict specialty sections, ready-made templates

**Requested and built:** 2027-01-02

### First-login setup (`apps/web-doctor/src/onboarding`)

- New doctors only. It opens once after login, can be skipped, and opens again from My profile.
- Step 1: name, specialty and chamber. Sign-up in the store does not ask for a specialty, so it is required here.
- Step 2: the default print profile with a preview, the doctor's degrees, other layouts, and the full editor.
- Step 3: the sections of the specialty with their templates. Nothing is ticked at first; accepted templates become the doctor's own.

### Specialty sections

- Physiotherapy, eye glass and diet chart show only for their own specialties, also where a doctor had turned them on before. They still show on a prescription that has something written in them.
- Treatment plan suggested physiotherapy names to every doctor whose Physiotherapy section was hidden. It no longer does.

### Templates

- DigitalRx had templates for ENT only (16 advice groups), and its item scores are mostly 1 to 3, so they say little about real use.
- 48 templates, 5 to 10 for each section, replace the first 350. Every line comes from the DigitalRx term lists and a test checks that; which lines go together was chosen by us. They have no medicines or doses. Specialties without their own are offered the general ones.

### To do

- [ ] A doctor reviews the templates before launch.
- [ ] Test the setup with a new account on the real API, online and in the desktop app.
- [ ] If the DigitalRx operation panel has published template files, import them in Admin, Clinical presets.
