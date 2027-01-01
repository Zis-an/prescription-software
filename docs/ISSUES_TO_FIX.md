# Issues to fix

Issues found while reviewing the app. We collect them here first, then fix them together on a new branch.

Status: **Open** (not started), **Fixing**, **Fixed**.

| # | Issue | Area | Status | Confirmed in the app |
|---|---|---|---|---|
| 1 | Opening a draft from the Drafts list uses the wrong ID | Prescription editor, drafts | Open | No, found by reading the code |
| 2 | No follow-up reminder SMS | Messages | Open, needs a decision | Not applicable, missing feature |
| 3 | The past-prescriptions script fills only notes and remarks | Suggestions | Open, needs a decision | No, found by reading the code |
| 4 | Custom sections and specialty fields do not learn or suggest | Suggestions | Open | No, found by reading the code |
| 5 | My items should show every preset, template and medicine, and let the doctor order them | My items | Open, needs a mockup | Not applicable, new request |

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

### 4a. Custom sections

These are the list sections a doctor adds in their print profile (Body, "+ List section"). The box on the pad (`editor/components/ProfileListCard.tsx`) is a plain input with no suggestions.

- [ ] Learn each item and its note when the prescription is saved.
- [ ] Suggest the doctor's own items and notes in the box, like the other sections.
- [ ] Choose the key. The section ID belongs to one print profile, so the same section in another chamber's profile would start empty. Using the section title would share them, but renaming the section would lose them.
- [ ] Allow the key on the server. `cleanKey` in `apps/api/src/doctor-items/item-input.ts` accepts only small letters and dots before the first `|`, so an ID with digits or a dash, or a Bangla title, is refused.

### 4b. Specialty fields

These are the forms for eye, ENT, cardiology, breast, gynaecology and others (`editor/sections/specialties`). They offer fixed options where there are any, but never what the doctor typed before.

- [ ] Learn typed text only: `text` fields, and typed values in `pick` and `chips` fields with `free`. Skip numbers, dates, results, diagrams and the fixed options.
- [ ] Leave out fields marked `visit`, and go through the other text fields one by one. Some are about one patient ("Married for", "Age of last child") and must not be suggested for another.
- [ ] Keep suggestions separate for each form and field, for example the cardiology murmur.

### For both

- [ ] Keep the current rules: no patient names or phone numbers, nothing over 200 characters, and only new items count when a prescription is corrected.
- [ ] Show them in My items, so the doctor can remove one.
- [ ] Test on a second computer that the suggestions sync.
- [ ] Decide with issue 3 whether older prescriptions should fill these too.

---

## 5. My items: full list, with the doctor's own order

**Requested:** 2027-01-02
**Where:** `apps/web-doctor/src/my-items`

### What is wanted

One page where the doctor sees everything the editor can suggest, and decides its order:

- the full ready-made preset list of every section
- templates and groups, ready-made and their own
- the full medicine list
- their notes, custom section items (issue 4) and anything they typed themselves
- a way to change the score or the order of each item

**Fixed rule:** a bound (sponsored) medicine always stays at the top. The doctor cannot move it, lower its score, or place another medicine above it. All other medicines can be changed.

### Today

| | Shown in My items | Can be reordered |
|---|---|---|
| Terms and notes the doctor used | Yes | No |
| Medicines the doctor used | Yes | Yes, except bound ones |
| Usual doses | Yes | No |
| Presets and medicines never used | No | No |
| Templates and groups | No, only in the editor | No, most used first |
| Custom section items | No (issue 4) | No |

Bound medicines are already locked on this page and come first in search, online and offline (`medicineOrder.ts` in the doctor app, `medicine-order.ts` in the API). A bound medicine the doctor never used is not on the page yet.

### To build

- [ ] Show each section's presets together with the doctor's own items, without repeats, marked "Ready-made" or "Mine".
- [ ] Add a Templates section, with the doctor's own and the ready-made ones.
- [ ] Show the whole medicine list with search, loading more rows as needed. It is too long to draw at once.
- [ ] Show every bound medicine first with a lock, used or not.
- [ ] Let the doctor order every section, not only medicines. Ordering a preset saves the doctor's own entry and never changes the shared preset.
- [ ] Keep the place on the server: `cleanData` in `apps/api/src/doctor-items/item-input.ts` keeps `pos` for medicines only, and templates have no place of their own.
- [ ] Use the same order in the editor's suggestions, online and offline.
- [ ] Keep "Go back to most used first" for each section.

### To test

- [ ] A bound medicine stays first after the doctor puts another medicine at the top, online and offline, in an empty box and in a search that concerns it.
- [ ] When a bind is removed, the medicine returns to its normal place and can be moved.
- [ ] One doctor's order does not change another doctor's list, and it syncs to their other computers.

### Decided on 2027-01-02

**Specialty.** A doctor sees only the presets, templates and sections of their own specialty, plus the general lists. Other specialties are never shown, and there is no button for them. This covers My items and the editor. What the doctor typed or saved themselves always stays, and the medicine list stays complete.

Today the app does not hold to this:

- Typing in a section also finds other specialties' terms, ranked last (`search` in `catalog/search.ts`).
- Templates list every specialty's groups, own specialty first (`groupsFor`).
- Physiotherapy, diet chart and eye glass start hidden for other specialties, but any doctor can turn them on in Layout (`editor/sections/layout.ts`).

- [ ] Leave out other specialties in search, templates, My items and Layout.
- [ ] Keep showing these sections on old prescriptions that already have them.
- [ ] Check every doctor's specialty text first. A blank or unknown specialty would get only the general lists.

**Hiding.** A doctor can hide a ready-made preset, with Undo. It is hidden only for that doctor, never for others, and the shared preset does not change.

- [ ] Save it as the doctor's own setting and sync it to their other computers.
- [ ] A hidden item stays hidden if it reaches a prescription another way, such as a template or a repeated visit.
- [ ] Add a "Hidden" list, so the doctor can bring an item back later.
- [ ] A bound medicine cannot be hidden.

### Score and position

They are kept separately today, in the doctor's own item (`doctor_items`):

- **Score** (`score`): rises by 1 for each saved prescription and halves after 60 days without use.
- **Position** (`data.pos`): set when the doctor moves a medicine. Use does not change it.

Order: bound medicines, then items with a position, then admin pins, then score. An item without a position is ordered by score.

DigitalRx has the score only. It goes up by 1 on each save, does not fade, can be typed in by the doctor, and -1 means hidden.

### Positions on a cleaned PC or in another chamber

Positions belong to the doctor's account, not to the PC or the chamber. They do not fade, and come back at the next login. Three cases to cover:

- [ ] Changes not yet sent (offline) are lost if the PC is cleaned. Tell the doctor when changes are still waiting to sync.
- [ ] While "My items" is locked by the plan or admin, the server accepts these changes without saving them (`sync.module.ts`, `doctorItem.*`), so they exist only on that PC. Say so on the page, and send them once it is unlocked.
- [ ] On a cleaned PC, a prescription saved before the items finish loading creates a new local copy without the position. `mergeItem` keeps that copy because it is newer, so that PC loses the position. The server still has it. Found by reading the code.

### Medicine remarks and section notes

They follow the same rule as other items: the doctor's position first, then the score, so the most used is at the top.

The score works today. Each saved prescription adds 1 to every remark and note on it, and the lists are ordered by it. An item's own notes come before notes written for other items in the section. Remarks are one list for all medicines.

- [ ] Let the doctor position remarks, and the notes of each item. The server drops `pos` for both today (`cleanData`).
- [ ] Use those positions in the editor: the remark and note menus, and the note box.
- [ ] Show the number of uses beside each note in My items. Terms and remarks show it already.
- [ ] Keep an item's own notes before the section's other notes, whatever their scores.
- [ ] Include the notes of custom sections (issue 4).

### Also decided

Taken from the reply on 2027-01-02, to confirm with the mockup:

- Position only. The doctor does not type a score; the number of uses is shown.
- Doctors who already use a section outside their specialty keep it. Others cannot turn it on.

### To decide

1. Show "Not used for 60 days" beside positioned items, without moving them. Recommended.
