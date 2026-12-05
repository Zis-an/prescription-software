import { Prisma, PrismaClient, Role, PrescriptionStatus } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import * as fs from "node:fs";
import * as path from "node:path";

const prisma = new PrismaClient();

/**
 * Seed subset from DGDA pack (MEDICINE_SEED_LIMIT).
 * Ongoing upsert (preserves ranking): SUPER_ADMIN POST /medicines/dgda-sync
 * or refresh pack via scripts/import-dgda-medicines.py then sync.
 */
type DgdaRow = (string | number | null)[];

function loadDgdaSubset(limit: number): Array<{
  externalId: string;
  brand: string;
  generic: string;
  strength: string | null;
  form: string | null;
  company: string | null;
  dar: string | null;
  system: string | null;
  useFor: string | null;
  priceBdt: number | null;
}> {
  if (limit <= 0) return [];
  const candidates = [
    process.env.DGDA_DRUGS_PATH?.trim(),
    path.resolve(process.cwd(), "../../app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
    path.resolve(process.cwd(), "app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
    path.resolve(__dirname, "../../app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
    path.resolve(__dirname, "../../../app-templates/frontend/clinical-os-doctor/data/dgda-drugs.js"),
  ].filter(Boolean) as string[];

  const file = candidates.find((p) => fs.existsSync(p));
  if (!file) return [];

  const raw = fs.readFileSync(file, "utf8");
  const jsonStart = raw.indexOf("{");
  const jsonEnd = raw.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd < 0) return [];

  const kb = JSON.parse(raw.slice(jsonStart, jsonEnd + 1)) as {
    meta: { cols: string[] };
    rows: DgdaRow[];
  };

  const cols = kb.meta.cols;
  const idx = (name: string) => cols.indexOf(name);

  return kb.rows.slice(0, limit).map((row) => ({
    externalId: String(row[idx("id")] ?? ""),
    brand: String(row[idx("brand")] ?? ""),
    generic: String(row[idx("generic")] ?? ""),
    strength: row[idx("strength")] != null ? String(row[idx("strength")]) : null,
    form: row[idx("form")] != null ? String(row[idx("form")]) : null,
    company: row[idx("company")] != null ? String(row[idx("company")]) : null,
    dar: row[idx("dar")] != null ? String(row[idx("dar")]) : null,
    system: row[idx("system")] != null ? String(row[idx("system")]) : "Allopathic",
    useFor: row[idx("useFor")] != null ? String(row[idx("useFor")]) : null,
    priceBdt:
      row[idx("priceBdt")] != null && row[idx("priceBdt")] !== ""
        ? Number(row[idx("priceBdt")])
        : null,
  }));
}

async function upsertUser(data: {
  email?: string;
  phone?: string;
  fullName: string;
  role: Role;
  password?: string;
  bmdcNumber?: string;
  specialty?: string;
}) {
  const passwordHash = data.password ? await bcrypt.hash(data.password, 10) : null;
  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        data.email ? { email: data.email } : undefined,
        data.phone ? { phone: data.phone } : undefined,
      ].filter(Boolean) as { email?: string; phone?: string }[],
    },
  });

  if (existing) {
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        fullName: data.fullName,
        role: data.role,
        email: data.email ?? existing.email,
        phone: data.phone ?? existing.phone,
        passwordHash: passwordHash ?? existing.passwordHash,
        bmdcNumber: data.bmdcNumber,
        specialty: data.specialty ?? existing.specialty ?? "general",
        isActive: true,
      },
    });
  }

  return prisma.user.create({
    data: {
      email: data.email,
      phone: data.phone,
      fullName: data.fullName,
      role: data.role,
      passwordHash,
      bmdcNumber: data.bmdcNumber,
      specialty: data.specialty || "general",
    },
  });
}

async function main() {
  const medicineLimit = Number(process.env.MEDICINE_SEED_LIMIT ?? 3000);

  const superAdmin = await upsertUser({
    email: "superadmin@clinicalos.local",
    phone: "+8801711000099",
    fullName: "Super Admin",
    role: Role.SUPER_ADMIN,
    password: "SuperAdmin123!",
  });

  const admin = await upsertUser({
    email: "admin@clinicalos.local",
    phone: "+8801711000088",
    fullName: "Platform Admin",
    role: Role.ADMIN,
    password: "Admin123!",
  });

  const doctor = await upsertUser({
    email: "ayesha.rahman@clinicalos.demo",
    phone: "+8801711000000",
    fullName: "Dr. Ayesha Rahman",
    role: Role.DOCTOR,
    password: "Doctor123!",
    bmdcNumber: "A-54321",
    specialty: "general",
  });

  const assistant = await upsertUser({
    email: "assistant@clinicalos.local",
    phone: "+8801711222333",
    fullName: "Rina Akter",
    role: Role.ASSISTANT,
    password: "Assistant123!",
  });

  const patientUser = await upsertUser({
    phone: "+8801811000001",
    fullName: "Karim Hossain",
    role: Role.PATIENT,
    password: "Patient123!",
  });

  const pharmacist = await upsertUser({
    email: "pharmacy@clinicalos.local",
    fullName: "City Pharmacy Desk",
    role: Role.PHARMACIST,
    password: "Pharmacy123!",
  });

  let chamber = await prisma.chamber.findFirst({ where: { name: "Green Life Chamber" } });
  if (!chamber) {
    chamber = await prisma.chamber.create({
      data: {
        name: "Green Life Chamber",
        address: "House 12, Road 4, Dhanmondi, Dhaka-1209",
        phone: "+8802-55000000",
        hours: "Sat–Thu 18:00–21:00",
        feeBdt: 800,
        padAccent: "#0b5f4b",
        paperDefault: "a5",
        logoUrl: null,
      },
    });
  } else {
    chamber = await prisma.chamber.update({
      where: { id: chamber.id },
      data: {
        padAccent: chamber.padAccent || "#0b5f4b",
        paperDefault: chamber.paperDefault || "a5",
      },
    });
  }

  await prisma.userChamber.upsert({
    where: { userId_chamberId: { userId: doctor.id, chamberId: chamber.id } },
    create: { userId: doctor.id, chamberId: chamber.id },
    update: {},
  });
  await prisma.userChamber.upsert({
    where: { userId_chamberId: { userId: assistant.id, chamberId: chamber.id } },
    create: { userId: assistant.id, chamberId: chamber.id },
    update: {},
  });

  let patient = await prisma.patient.findFirst({ where: { phone: "+8801811000001" } });
  if (!patient) {
    patient = await prisma.patient.create({
      data: {
        name: "Karim Hossain",
        nameBn: "করিম হোসেন",
        phone: "+8801811000001",
        ageYears: 42,
        sex: "male",
        allergies: ["Penicillin"],
        conditions: ["Type 2 Diabetes Mellitus", "Hypertension"],
        ownerDoctorId: doctor.id,
      },
    });
  }

  // Import / top-up DGDA pack whenever the catalog is thin (old seeds stopped at 3 fallbacks).
  const medicineCount = await prisma.medicine.count();
  const rows = loadDgdaSubset(medicineLimit);
  if (rows.length === 0 && medicineCount === 0) {
    // Fallback sample medicines if DGDA file unavailable
    await prisma.medicine.createMany({
      data: [
        {
          externalId: "SAMPLE-1",
          brand: "Napa",
          generic: "Paracetamol",
          strength: "500 mg",
          form: "Tablet",
          company: "Beximco",
          searchRank: 10,
          boostScore: 100,
        },
        {
          externalId: "SAMPLE-2",
          brand: "Seclo",
          generic: "Omeprazole",
          strength: "20 mg",
          form: "Capsule",
          company: "Square",
          searchRank: 20,
          boostScore: 50,
        },
        {
          externalId: "SAMPLE-3",
          brand: "Amodis",
          generic: "Amlodipine",
          strength: "5 mg",
          form: "Tablet",
          company: "Square",
          searchRank: 30,
          boostScore: 0,
        },
      ],
    });
  } else if (rows.length > 0 && medicineCount < Math.min(medicineLimit, 500)) {
    const chunk = 500;
    for (let i = 0; i < rows.length; i += chunk) {
      const slice = rows.slice(i, i + chunk).filter((r) => r.externalId && r.brand);
      await prisma.medicine.createMany({
        data: slice.map((r, idx) => ({
          ...r,
          searchRank: 1000 + i + idx,
          boostScore: 0,
        })),
        skipDuplicates: true,
      });
    }
  }

  // Boost a couple of common brands so Super Admin ranking is visible out of the box
  await prisma.medicine.updateMany({
    where: { brand: { equals: "Napa", mode: "insensitive" } },
    data: { boostScore: 1000, searchRank: 1 },
  });

  const existingRx = await prisma.prescription.findFirst({
    where: { patientId: patient.id, status: PrescriptionStatus.SIGNED },
  });
  if (!existingRx) {
    await prisma.prescription.create({
      data: {
        patientId: patient.id,
        doctorId: doctor.id,
        chamberId: chamber.id,
        status: PrescriptionStatus.SIGNED,
        diagnosis: "Type 2 DM — follow-up",
        advice: "Low sugar diet; check FBS in 2 weeks",
        signedAt: new Date(),
        shareToken: "demo-share-karim",
        verifyCode: "DEMO01",
        lines: {
          create: [
            {
              brand: "Napa",
              generic: "Paracetamol",
              strength: "500 mg",
              dose: "1 tablet",
              frequency: "TID",
              duration: "3 days",
              instructions: "After food",
              sortOrder: 0,
            },
          ],
        },
      },
    });
  }

  await prisma.orgSetting.upsert({
    where: { key: "branding" },
    create: { key: "branding", value: { name: "Clinical OS", accent: "#0b5f4b" } },
    update: { value: { name: "Clinical OS", accent: "#0b5f4b" } },
  });

  await prisma.orgSetting.upsert({
    where: { key: "support.super_admin_phone" },
    create: { key: "support.super_admin_phone", value: "+8801711000099" },
    update: { value: "+8801711000099" },
  });
  await prisma.orgSetting.upsert({
    where: { key: "support.super_admin_name" },
    create: { key: "support.super_admin_name", value: "Super Admin (Clinical OS)" },
    update: { value: "Super Admin (Clinical OS)" },
  });
  await prisma.orgSetting.upsert({
    where: { key: "support.helpdesk_phone" },
    create: { key: "support.helpdesk_phone", value: "+8809611001111" },
    update: { value: "+8809611001111" },
  });
  await prisma.orgSetting.upsert({
    where: { key: "support.helpdesk_email" },
    create: { key: "support.helpdesk_email", value: "helpdesk@clinicalos.local" },
    update: { value: "helpdesk@clinicalos.local" },
  });

  const librarySeed: Array<{
    kind: "GUIDELINE" | "ANATOMY" | "JOURNAL" | "HOWTO" | "CASE_STUDY";
    title: string;
    summary: string;
    body: string;
    tags: string[];
    coverAccent: string;
    sourceUrl?: string;
    meta?: Record<string, unknown>;
    sortOrder: number;
  }> = [
    {
      kind: "GUIDELINE",
      title: "Hypertension — clinic quick start",
      summary: "BP staging, first-line drugs, and when to escalate in outpatient chambers.",
      body: `# Hypertension quick start

## Measure
- Seated, 5 minutes rest, both arms once per new patient.
- Confirm elevated readings on a second visit unless hypertensive urgency.

## First-line (uncomplicated)
- Lifestyle: salt, weight, activity, smoking.
- Start ACEI/ARB or CCB or thiazide — match comorbidity (DM → ACEI/ARB preferred).

## Follow-up
- Recheck in 2–4 weeks after start or dose change.
- Document home BP if patient can measure reliably.

## Red flags
- Chest pain, neuro deficit, pregnancy, creatinine rise → urgent referral.`,
      tags: ["hypertension", "guideline", "bp", "cardio"],
      coverAccent: "#0b5f4b",
      sortOrder: 10,
    },
    {
      kind: "GUIDELINE",
      title: "Type 2 diabetes follow-up checklist",
      summary: "Visit checklist for known T2DM: sugars, meds, feet, eyes, sick-day rules.",
      body: `# T2DM follow-up

1. Review FBS / PPG / HbA1c trend and hypoglycemia episodes.
2. Med adherence + renal dosing (metformin, SGLT2 if used).
3. Feet inspection; refer neuropathy / ulcer early.
4. Annual eye / kidney screening reminder.
5. Sick-day: never stop basal insulin without plan; hydrate; early contact.`,
      tags: ["diabetes", "guideline", "t2dm", "endocrine"],
      coverAccent: "#147a61",
      sortOrder: 20,
    },
    {
      kind: "GUIDELINE",
      title: "Antibiotic stewardship — outpatient",
      summary: "Avoid unnecessary antibiotics; duration and allergy safety in chamber practice.",
      body: `# Outpatient antibiotics

- Viral URTI: no antibiotic; counsel return precautions.
- Confirm penicillin allergy history before beta-lactams.
- Prefer narrow spectrum and shortest evidence-based course.
- Document indication on every Rx line.`,
      tags: ["antibiotic", "stewardship", "infection", "guideline"],
      coverAccent: "#0b4f6c",
      sortOrder: 30,
    },
    {
      kind: "ANATOMY",
      title: "Heart chambers — 3D studio",
      summary: "Interactive chambers & great vessels with explode, layers, and clinical blurbs.",
      body: `# Heart 3D studio

Open **Open 3D studio** for orbit / explode / layer isolation — beyond static Sketchfab embeds from legacy portals.

Use when teaching juniors or explaining echo findings to patients at a high level.`,
      tags: ["anatomy", "heart", "3d", "cardio"],
      coverAccent: "#8a2f2f",
      meta: { modelKit: "heart", specialty: "cardiology" },
      sortOrder: 35,
    },
    {
      kind: "ANATOMY",
      title: "Coronary territories — 3D studio",
      summary: "LAD, LCx, RCA wall territories with selectable clinical notes.",
      body: `# Coronary 3D studio

Map ECG leads to wall territories. Isolate myocardium vs vessel courses; explode for teaching.`,
      tags: ["anatomy", "heart", "coronary", "3d", "cardio"],
      coverAccent: "#a33a3a",
      meta: { modelKit: "coronary", specialty: "cardiology" },
      sortOrder: 40,
    },
    {
      kind: "ANATOMY",
      title: "Lung lobes — 3D studio",
      summary: "Interactive lobe model with airway layer and auscultation-oriented blurbs.",
      body: `# Lungs 3D studio

Toggle parenchyma vs airway. Use labels while practicing auscultation zones.`,
      tags: ["anatomy", "lung", "3d", "respiratory", "auscultation"],
      coverAccent: "#1f4e79",
      meta: { modelKit: "lungs", specialty: "pulmonology" },
      sortOrder: 50,
    },
    {
      kind: "ANATOMY",
      title: "Abdomen quadrants — 3D studio",
      summary: "RUQ/LUQ/RLQ/LLQ organs with cross-section clip for OPD localization.",
      body: `# Abdomen 3D studio

Clip and explode solid vs hollow viscera when discussing pain migration.`,
      tags: ["anatomy", "abdomen", "3d", "opd"],
      coverAccent: "#5b4b8a",
      meta: { modelKit: "abdomen", specialty: "gastroenterology" },
      sortOrder: 60,
    },
    {
      kind: "ANATOMY",
      title: "Brain overview — 3D studio",
      summary: "Cerebrum, cerebellum, brainstem with isolate and clinical focus notes.",
      body: `# Brain 3D studio

Useful for relating focal deficits to approximate regions in OPD neuro screening.`,
      tags: ["anatomy", "brain", "3d", "neuro"],
      coverAccent: "#6b3d6e",
      meta: { modelKit: "brain", specialty: "neurology" },
      sortOrder: 65,
    },
    {
      kind: "CASE_STUDY",
      title: "Chest pain in a 54-year-old smoker",
      summary: "OPD → ECG territories → when to refer. Teaching case with discussion points.",
      body: `# Case

**HPI:** 54M smoker, 40 min exertional central chest pressure, relieved by rest. No syncope.

**Exam:** BP 148/92, HR 88, SpO2 98% RA. Heart sounds normal. No crackles.

**ECG:** Subtle ST depression V4–V6.

## Discussion
1. Risk stratify (HEART / clinical gestalt).
2. Open Coronary 3D studio — lateral wall / LCx teaching.
3. Disposition: urgent cardiology if ongoing pain / rising troponin.

## Take-home
Document time of onset, risk factors, and ECG changes clearly on the Rx advice line.`,
      tags: ["case", "chest-pain", "cardio", "ecg"],
      coverAccent: "#8a2f2f",
      sourceUrl: "https://example.clinicalos.local/cases/chest-pain-54m.pdf",
      meta: {
        author: "Dr. Ayesha Rahman",
        source: "Clinical OS teaching pack",
        specialty: "cardiology",
        previewUrl: "https://example.clinicalos.local/cases/chest-pain-54m.pdf",
        downloadUrl: "https://example.clinicalos.local/cases/chest-pain-54m.pdf",
      },
      sortOrder: 25,
    },
    {
      kind: "CASE_STUDY",
      title: "Fever and RUQ pain — outpatient triage",
      summary: "Charcot triad thinking in chamber practice; what not to miss before referral.",
      body: `# Case

**HPI:** 42F, 2 days fever, RUQ pain after fatty meal. Nausea.

**Exam:** Temp 38.4°C, tender RUQ, Murphy positive.

## Discussion
1. Differential: cholangitis vs cholecystitis vs hepatitis.
2. Use Abdomen 3D studio for RUQ landmarks.
3. Urgent labs + ultrasound; do not delay if septic.

## Take-home
Record Murphy sign and fever onset; escalate early if jaundice + hypotension.`,
      tags: ["case", "ruq", "hepatobiliary", "infection"],
      coverAccent: "#a65d4a",
      meta: {
        author: "Platform Admin",
        source: "Green Life Chamber M&M",
        specialty: "gastroenterology",
        previewUrl: "https://example.clinicalos.local/cases/ruq-fever.pdf",
      },
      sortOrder: 26,
    },
    {
      kind: "CASE_STUDY",
      title: "Uncontrolled T2DM follow-up",
      summary: "Missed meds, foot check deferred — structured revisit plan.",
      body: `# Case

**HPI:** 58M T2DM, HbA1c 9.8%, on metformin only. No hypoglycemia.

**Exam:** BMI 29, feet — early callus, pulses present.

## Discussion
1. Adherence + diet review before adding agents.
2. Apply T2DM guideline checklist from Library.
3. Schedule foot care and eye referral.

## Take-home
Never skip feet on “routine” DM visits.`,
      tags: ["case", "diabetes", "follow-up"],
      coverAccent: "#147a61",
      meta: {
        author: "Dr. Ayesha Rahman",
        source: "Clinical OS teaching pack",
        specialty: "endocrinology",
      },
      sortOrder: 27,
    },
    {
      kind: "JOURNAL",
      title: "SGLT2 inhibitors in clinic practice — digest",
      summary: "Practical takeaways on heart-kidney benefit, genital infection counseling, and sick days.",
      body: `# Digest

Recent clinic-facing summaries emphasize CV and renal benefit beyond glucose lowering.
Counsel genital hygiene; pause in severe dehydration / acute illness.
Not a substitute for reading full papers — use as a prompt for shared decision-making.`,
      tags: ["journal", "sglt2", "diabetes", "cardio"],
      coverAccent: "#0b5f4b",
      sourceUrl: "https://example.clinicalos.local/journals/sglt2-digest",
      sortOrder: 70,
    },
    {
      kind: "JOURNAL",
      title: "Blood pressure targets in older adults — digest",
      summary: "Balance stroke prevention vs. falls; individualized targets for frail patients.",
      body: `# Digest

Aggressive targets help many; frail elders may need gentler goals.
Review orthostatic symptoms and polypharmacy at each visit.`,
      tags: ["journal", "hypertension", "geriatrics"],
      coverAccent: "#147a61",
      sourceUrl: "https://example.clinicalos.local/journals/bp-older-adults",
      sortOrder: 80,
    },
    {
      kind: "JOURNAL",
      title: "Post-viral cough in OPD — digest",
      summary: "When to reassure, when to image, and red flags after respiratory infection.",
      body: `# Digest

Most post-viral cough settles in weeks. Red flags: hemoptysis, weight loss, night sweats, hypoxia.
Avoid cascading antibiotics without a new indication.`,
      tags: ["journal", "cough", "respiratory"],
      coverAccent: "#0b4f6c",
      sortOrder: 90,
    },
    {
      kind: "HOWTO",
      title: "How to sync after offline clinic",
      summary: "Push signed Rx, pull cloud changes, and clear conflicts safely.",
      body: `# Sync after offline work

1. Confirm the header sync pill when back online.
2. Click **Sync now**.
3. If Conflicts appear, open the panel and choose Keep local or Use cloud.
4. Still failing → call Super Admin with the conflict id.`,
      tags: ["howto", "sync", "offline"],
      coverAccent: "#0b5f4b",
      sortOrder: 5,
    },
    {
      kind: "HOWTO",
      title: "How to print the Rx pad",
      summary: "Signed prescription → Print / Rx pad → correct paper size.",
      body: `# Print pad

1. Open a signed prescription.
2. Use **Print / Rx pad**.
3. Browser zoom 100%; choose A4 or A5 to match chamber settings.`,
      tags: ["howto", "print", "pad"],
      coverAccent: "#147a61",
      sortOrder: 6,
    },
    {
      kind: "HOWTO",
      title: "When to call Super Admin",
      summary: "Login, BMDC, account lock, and repeated sync failure escalation path.",
      body: `# Escalate

Call Super Admin for: account lock, BMDC correction, OTP never arriving, sync dead-letter.
Call Clinic Admin for: chamber hours, queue/reception, day-to-day settings.
Numbers are also in Helper → Contacts.`,
      tags: ["howto", "support", "admin", "contact"],
      coverAccent: "#8a5a00",
      sortOrder: 7,
    },
  ];

  const keepTitles = new Set(librarySeed.map((i) => `${i.kind}::${i.title}`));
  // Drop legacy anatomy primers replaced by 3D studio kits (old titles no longer seeded).
  const staleAnatomy = await prisma.libraryItem.findMany({
    where: { kind: "ANATOMY" },
    select: { id: true, title: true, kind: true },
  });
  for (const row of staleAnatomy) {
    if (!keepTitles.has(`${row.kind}::${row.title}`)) {
      await prisma.libraryItem.delete({ where: { id: row.id } });
    }
  }

  for (const item of librarySeed) {
    const { meta, ...rest } = item;
    const data = {
      ...rest,
      meta: meta === undefined ? undefined : (meta as Prisma.InputJsonValue),
      published: true,
      createdById: superAdmin.id,
    };
    const existing = await prisma.libraryItem.findFirst({
      where: { title: item.title, kind: item.kind },
    });
    if (existing) {
      await prisma.libraryItem.update({
        where: { id: existing.id },
        data,
      });
    } else {
      await prisma.libraryItem.create({ data });
    }
  }

  // eslint-disable-next-line no-console
  console.log("Seed complete:", {
    superAdmin: superAdmin.email,
    admin: admin.email,
    doctor: doctor.email,
    assistant: assistant.email,
    patientUser: patientUser.phone,
    pharmacist: pharmacist.email,
    medicines: await prisma.medicine.count(),
    libraryItems: await prisma.libraryItem.count(),
    demoShare: "/prescriptions/share/demo-share-karim",
    demoVerify: "/prescriptions/verify/DEMO01",
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
