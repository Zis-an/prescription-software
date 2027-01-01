# Gap plan: Clinical OS

Closes the gaps found in the comparison with our other product (DigitalRx web).

**Branch:** merged to `main` from `feat/clinic-essentials`.

## Rules for every step

1. **Take the idea, not the screen.** No DigitalRx code, wording or layout is copied. Each step says what ours does better.
2. **Our own titles.** Each feature has its own name. The common name is kept as a hint or a search word, so doctors still find it.
3. **Optional by default.** A doctor who does not need a feature sees no extra field.
4. **Old data keeps working.** Saved prescriptions, offline copies and older desktop apps must open and sync.
5. **One step, one commit.** Each has tests, passes type checks and builds, and is ticked here.

## Steps

| # | Our title | Common name | What ours does better | Size | Status |
|---|---|---|---|---|---|
| 1 | Body measures on print | Weight/height header | Uses what was measured at this visit first, then the patient record | S | Done |
| 2 | Treatment plan heading | Plan of treatment | Prints under its own heading, also when Advice is hidden | S | Done |
| 3 | Age & birth record | Age, DOB | One box takes `5m`, `2y 3m`, `12d`, `35` or a date of birth; the age then grows by itself | M | Done |
| 4 | Route & supply | Route, total quantity | Route on every medicine, not only injections; quantity worked out from dose and days, and can be changed | M | Done |
| 5 | Contact & identity | Father/spouse, NID, email | One contact person with relation and phone; NID hidden from lists and shared pages | S | Done |
| 6 | Patient messages | SMS settings, reminder, report | Bangla/English templates with live preview and SMS count; booking, reminder and follow-up; a log with status | L | On hold: no SMS company chosen yet |
| 7 | Patient finder | Research | Combine filters (all/any, not), save a search, open the patient from the result | M | Done |
| 8 | Data export | Excel report | Choose columns; names and phones left out unless asked; each export is logged | S | Done |
| 9 | Dental work & dues | Treatment payment | Linked to the tooth chart; planned/done; estimate, discount, instalments, balance, receipt | L | Done |
| 10 | Immunisation record | Vaccination chart | EPI and adult schedules, next due date, batch number, printable card | M | Built and compared with WHO and EPI sources; a doctor must still sign `docs/VACCINE_REVIEW.md` |
| 11 | Disease-control log | DMARD chart | Any long-term medicine: dose changes, effect, side effects, monitoring tests due | M | Done |
| 12 | Baseline tests | Baseline investigation chart | Marks a result as baseline and shows change from it in the present Summary grid | S | Done |
| 13 | Tests before next visit | Follow-up investigation | Printed with the follow-up date; offered as "advised" at that visit | S | Done |
| 14 | Patient sticker | Patient label | Barcode sticker in common label sizes, several copies | S | Done |
| 15 | Receipt design | Money receipt settings | Logo, header, footer and shown fields, with a live preview | S | Done |
| 16 | Snap a report | Camera capture | Take several pages, retake, then save to Attachments | S | Done |
| 17 | Practice insights | Reports | Adds complaints, age and sex, new/returning, and messages | M | Done; messages wait for step 6 |

## Order

- **Release A, safety and paper:** 1–5
- **Release B, reaching patients and using data:** 6–8
- **Release C, specialties:** 9–12
- **Release D, small conveniences:** 13–17

## Design notes

**3. Age & birth record.** The patient gets `birth_date` and `birth_precision` (`exact`, `day`, `month`, `year`). A typed age is stored as an estimated birth date; only an `exact` date prints as "Date of birth". `age_years` stays, kept in step by the API, so older apps and reports still work. Patients saved before this keep their stored age until someone edits it: we do not know when it was written.

**4. Route & supply.** Both are optional fields on the medicine line inside the prescription content, so no database change is needed. Quantity is worked out only when it is certain (tablets, capsules, suppositories, vials and ampoules with a slot dose and a fixed duration). For syrups, drops, inhalers, creams, "as needed" and "continue" the doctor types it.

**6. Patient messages.** Built and tested with the console provider. Nothing is sent to real patients until SMS credit is configured. Bulk messages come last, only to patients who agreed, with a check screen before sending.

**7. Patient finder.** Works on the doctor's own patients and own prescriptions. Clinical names match by whole words ("Ace" does not find Paracetamol); `diabet*` asks for a beginning. "Not" rules also keep patients of whom it is not known. Saved searches are kept on the server, per doctor.

**8. Data export.** Doctor only, own patients only, and recorded in the audit log.

**9. Dental work & dues.** The balance is always worked out, never stored. Payments are voided, not deleted, and have their own numbers (`DT-`). They show in Accounts > Income on their own line and are not part of the visit-fee day close. Only the doctor records them for now.

**10. Immunisation record.** The schedule is one file, `apps/web-doctor/src/patients/vaccines/schedule.ts`, with its sources at the top. It was compared with public EPI and WHO sources in January 2027; the sheet for the doctor, with the open questions, is `docs/VACCINE_REVIEW.md`. MR given before 9 months (2026 outbreak) is kept as an extra dose and the routine two stay due. Doses given too soon and courses started after 12 months get a note; no date is changed for them. **Vaccination** is also a section of the Rx editor, off for every doctor until ticked under + > Layout (saved per doctor). It offers this patient's due vaccines; each line is advised or given, and given ones go to the Immunisation tab when the prescription is saved. No due date is made up when the date of birth or the last dose is not known.

**11. Disease-control log.** The **Long-term medicines** tab of the patient page, and a button beside the patient's name in the Rx editor that says when a test is late or due within 14 days. One card per medicine: dose, tests and a dated log of starts, dose changes, effects, side effects and stops. No medicine, test or interval is built in: the doctor sets how often each test is repeated. A test counts as done from a recorded result of the same name ("SGPT" is also "SGPT (ALT)") or when the doctor ticks it. Every doctor of the patient sees the log; only the one who added a medicine changes it.

**12. Baseline tests.** Each doctor marks their own baseline, one day per test. Only the mark is saved, so a corrected result also corrects the change. Results in words, in another unit or like "< 0.5" are shown side by side, not subtracted.

**13. Tests before next visit.** Kept in the follow-up (`fu.tests`), so no database change. The line is also part of the Bangla advice text, for the patient app and older readers. At the next visit the doctor adds the tests as advised again, or as reports the patient brought.

**14. Patient sticker.** On the patient page. Roll labels from 38 × 25 to 100 × 50 mm and two A4 sheets, which can start at any label. The barcode is the one on the prescription, so the same scanner opens the patient. The mobile number is off until chosen.

**15. Receipt design.** Under Accounts, one design per doctor and chamber, also used by the assistant and for dental receipts. Status, number, date, patient and amount cannot be hidden, and an unpaid slip always says it is not a receipt. If the server does not answer, the design used last prints.

**16. Snap a report.** In the Attachments tab. Up to 30 pages, saved as one PDF made on this device, or as separate photos. Without a camera the same dialog takes photo files. Browsers open the camera only on https.

**17. Practice insights.** The Reports page has two tabs. **Overview** is in every plan: four counts by day, week or month, top diagnoses and medicines. **Advanced** is in the plans with the "Advanced reports" switch (Pro and Clinic Plus at first; an admin changes it per plan): any dates up to a year, new and returning patients, age and sex, top complaints, diagnoses, medicines and tests, busiest days and hours, follow-ups kept or missed, income, chambers compared, print and Excel. Other plans see what it holds and a link to the plans; the API refuses it too. "First visit" means this doctor had not prescribed for the patient before in any chamber. The age is the one at the visit. Income is counted as in Accounts. Message figures come with step 6.

## Open decisions (needed before the step, not now)

- **6:** SMS provider and who pays for the credit.
- **10:** a named doctor to check and sign `docs/VACCINE_REVIEW.md`. Step 11 needs no check of intervals: each doctor sets their own.
