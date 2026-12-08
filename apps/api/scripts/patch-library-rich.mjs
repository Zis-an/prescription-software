/**
 * One-shot: push rich magazine meta/body onto demo library articles without full DGDA seed.
 * Run: node scripts/patch-library-rich.mjs  (from apps/api)
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const patches = [
  {
    kind: "GUIDELINE",
    title: "Hypertension — clinic quick start",
    body: `# Hypertension quick start

> Treat the patient in front of you — not only the sheet of numbers. Confirm technique before escalating drugs.

## Measure
- Seated, 5 minutes rest, both arms once per new patient.
- Confirm elevated readings on a second visit unless hypertensive urgency.

![Confirm cuff size and seated posture before charting stage](/library/figure-bp-cuff.svg)

## First-line (uncomplicated)
- Lifestyle: salt, weight, activity, smoking.
- Start ACEI/ARB or CCB or thiazide — match comorbidity (DM → ACEI/ARB preferred).

## Follow-up
- Recheck in 2–4 weeks after start or dose change.
- Document home BP if patient can measure reliably.

## Red flags
- Chest pain, neuro deficit, pregnancy, creatinine rise → urgent referral.`,
    meta: {
      author: "Clinical OS editorial",
      source: "Chamber guideline pack",
      specialty: "cardiology",
      heroImage: "/library/cover-hypertension.svg",
      readingMinutes: 4,
      keyPoints: [
        "Confirm technique before staging or starting drugs",
        "Match first-line choice to comorbidity (DM → ACEI/ARB)",
        "Recheck 2–4 weeks after start or dose change",
        "Escalate urgently for chest pain, neuro deficit, pregnancy, or rising creatinine",
      ],
      figures: [
        {
          src: "/library/figure-bp-cuff.svg",
          caption: "Seated BP check — confirm cuff and posture",
          credit: "Clinical OS illustration",
        },
      ],
    },
  },
  {
    kind: "CASE_STUDY",
    title: "Chest pain in a 54-year-old smoker",
    body: `# Presentation

**HPI:** 54M smoker, 40 min exertional central chest pressure, relieved by rest. No syncope.

**Exam:** BP 148/92, HR 88, SpO2 98% RA. Heart sounds normal. No crackles.

**ECG:** Subtle ST depression V4–V6.

> This is a teaching narrative — open the Coronary 3D studio when you want wall territories, not a PDF flip.

![Schematic ECG strip highlighting lateral leads](/library/figure-ecg.svg)

## Discussion
1. Risk stratify (HEART / clinical gestalt).
2. Open Coronary 3D studio — lateral wall / LCx teaching.
3. Disposition: urgent cardiology if ongoing pain / rising troponin.

## Take-home
Document time of onset, risk factors, and ECG changes clearly on the Rx advice line.`,
    meta: {
      author: "Dr. Ayesha Rahman",
      source: "Clinical OS teaching pack",
      specialty: "cardiology",
      heroImage: "/library/cover-chest-pain.svg",
      readingMinutes: 5,
      keyPoints: [
        "Exertional pressure + smoking = assume ACS until proven otherwise",
        "Map ECG changes to coronary territories in 3D studio",
        "Document onset time and ECG leads on the advice line",
        "Escalate if pain persists or troponin rises",
      ],
      figures: [
        {
          src: "/library/figure-ecg.svg",
          caption: "Schematic lateral-lead ST depression for teaching",
          credit: "Clinical OS illustration",
        },
      ],
    },
    clearSourceUrl: true,
  },
  {
    kind: "CASE_STUDY",
    title: "Fever and RUQ pain — outpatient triage",
    body: `# Presentation

**HPI:** 42F, 2 days fever, RUQ pain after fatty meal. Nausea.

**Exam:** Temp 38.4°C, tender RUQ, Murphy positive.

> Do not wait for a perfect photo of Charcot triad — early labs and ultrasound beat delayed reassurance.

## Discussion
1. Differential: cholangitis vs cholecystitis vs hepatitis.
2. Use Upper abdomen 3D studio for epigastric / LUQ landmarks.
3. Urgent labs + ultrasound; do not delay if septic.

## Take-home
Record Murphy sign and fever onset; escalate early if jaundice + hypotension.`,
    meta: {
      author: "Platform Admin",
      source: "Green Life Chamber M&M",
      specialty: "gastroenterology",
      heroImage: "/library/cover-ruq.svg",
      readingMinutes: 4,
      keyPoints: [
        "Fever + RUQ pain after fatty meal → biliary first",
        "Document Murphy sign and fever onset",
        "Ultrasound early; do not delay if septic features appear",
        "Use abdomen 3D studio for landmark teaching",
      ],
    },
    clearSourceUrl: true,
  },
  {
    kind: "JOURNAL",
    title: "SGLT2 inhibitors in clinic practice — digest",
    body: `# Clinic digest

> Heart–kidney benefit is the story patients remember — glucose is only part of the pitch.

Recent clinic-facing summaries emphasize CV and renal benefit beyond glucose lowering.

## Counseling that sticks
- Genital hygiene and mycotic infection risk — say it plainly.
- Pause in severe dehydration / acute illness; restart when eating and drinking.
- Sick-day plan belongs on the advice line, not only in conversation.

## Shared decision prompt
Not a substitute for reading full papers — use this illustrated digest to frame the visit, then offer the source for deeper reading.`,
    meta: {
      author: "Clinical OS journal desk",
      source: "Practice digest",
      specialty: "endocrinology",
      heroImage: "/library/cover-sglt2.svg",
      readingMinutes: 3,
      keyPoints: [
        "Frame CV/renal benefit beyond glucose",
        "Counsel genital infection risk explicitly",
        "Pause during dehydration / acute illness",
        "Write the sick-day plan on the advice line",
      ],
    },
    clearSourceUrl: true,
  },
];

async function main() {
  let updated = 0;
  for (const patch of patches) {
    const row = await prisma.libraryItem.findFirst({
      where: { title: patch.title, kind: patch.kind },
    });
    if (!row) {
      console.warn("missing", patch.kind, patch.title);
      continue;
    }
    await prisma.libraryItem.update({
      where: { id: row.id },
      data: {
        body: patch.body,
        meta: patch.meta,
        ...(patch.clearSourceUrl ? { sourceUrl: null } : {}),
      },
    });
    updated += 1;
    console.log("updated", patch.kind, patch.title);
  }
  console.log("done", updated);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
