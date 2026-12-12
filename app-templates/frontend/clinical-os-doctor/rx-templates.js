/**
 * Clinical OS — Phase B: syndrome templates + clinical phrase corpus
 */
(function (global) {
  const TEMPLATES = [
    {
      id: "uri",
      label: "URI / Pharyngitis",
      specialty: "General",
      chiefComplaint: "Sore throat, mild fever for 2–3 days",
      diagnosis: "Acute pharyngitis / upper respiratory tract infection",
      advice: "Warm saline gargle. Rest. Return if high fever or difficulty swallowing.",
      adviceBn: "গরম লবণ পানি দিয়ে গলা কুলি করুন। বিশ্রাম নিন। জ্বর বা গিলতে কষ্ট হলে ফিরে আসুন।",
      followUpDays: 7,
      meds: [
        {
          drugId: "D-001",
          query: "Azithromycin 500",
          dose: "1 tablet",
          frequency: "OD",
          durationDays: 3,
          instruction: "1 hour before meal",
          instructionBn: "খাবারের ১ ঘণ্টা আগে",
        },
        {
          drugId: "D-002",
          query: "Paracetamol 500",
          dose: "1 tablet",
          frequency: "q6h PRN",
          durationDays: 3,
          instruction: "After food",
          instructionBn: "খাবারের পরে",
        },
      ],
    },
    {
      id: "dm-fu",
      label: "DM follow-up",
      specialty: "Medicine",
      chiefComplaint: "Routine diabetes follow-up",
      diagnosis: "Type 2 Diabetes Mellitus — stable",
      advice: "Diet control. Walk 30 minutes daily. Do not skip medicines.",
      adviceBn: "খাদ্য নিয়ন্ত্রণ করুন। প্রতিদিন ৩০ মিনিট হাঁটুন। ওষুধ বাদ দেবেন না।",
      followUpDays: 30,
      meds: [
        {
          drugId: "D-003",
          query: "Metformin 500",
          dose: "1 tablet",
          frequency: "BID",
          durationDays: 30,
          instruction: "With meals",
          instructionBn: "খাবারের সাথে",
        },
      ],
    },
    {
      id: "htn",
      label: "HTN review",
      specialty: "Medicine",
      chiefComplaint: "Blood pressure check / headache",
      diagnosis: "Essential hypertension — review",
      advice: "Check BP at home. Low-salt diet. Continue antihypertensives.",
      adviceBn: "বাড়িতে রক্তচাপ মাপুন। কম লবণ খান। ওষুধ চালিয়ে যান।",
      followUpDays: 14,
      meds: [
        {
          drugId: "D-004",
          query: "Amlodipine 5",
          dose: "1 tablet",
          frequency: "OD",
          durationDays: 30,
          instruction: "Morning",
          instructionBn: "সকালে",
        },
      ],
    },
    {
      id: "gerd",
      label: "GERD / Dyspepsia",
      specialty: "General",
      chiefComplaint: "Burning in chest / upper abdomen after meals",
      diagnosis: "Gastroesophageal reflux / dyspepsia",
      advice: "Avoid spicy food late at night. Elevate head of bed. Review if vomiting blood.",
      adviceBn: "রাতে ঝাল খাবার এড়ান। মাথা উঁচু করে ঘুমান। রক্তবমি হলে জানান।",
      followUpDays: 14,
      meds: [
        {
          drugId: "D-006",
          query: "Pantoprazole 40",
          dose: "1 tablet",
          frequency: "OD",
          durationDays: 14,
          instruction: "Before breakfast",
          instructionBn: "সকালের খাবারের আগে",
        },
      ],
    },
    {
      id: "allergic-rhinitis",
      label: "Allergic rhinitis",
      specialty: "General",
      chiefComplaint: "Sneezing, runny nose, itchy eyes",
      diagnosis: "Allergic rhinitis",
      advice: "Avoid dust and smoke. Use antihistamine as directed.",
      adviceBn: "ধুলা ও ধোঁয়া এড়ান। নির্দেশ অনুযায়ী অ্যান্টিহিস্টামিন খান।",
      followUpDays: 14,
      meds: [
        {
          drugId: "D-009",
          query: "Fexofenadine 120",
          dose: "1 tablet",
          frequency: "OD",
          durationDays: 7,
          instruction: "Evening",
          instructionBn: "সন্ধ্যায়",
        },
      ],
    },
    {
      id: "asthma-exacerbation",
      label: "Asthma flare",
      specialty: "Medicine",
      chiefComplaint: "Wheeze / shortness of breath",
      diagnosis: "Bronchial asthma — acute exacerbation",
      advice: "Use inhaler correctly. Seek care if SpO₂ drops or speech is difficult.",
      adviceBn: "ইনহেলার সঠিকভাবে ব্যবহার করুন। শ্বাসকষ্ট বাড়লে দ্রুত চিকিৎসা নিন।",
      followUpDays: 7,
      meds: [
        {
          drugId: "D-022",
          query: "Salbutamol inhaler",
          dose: "2 puffs",
          frequency: "q6h PRN",
          durationDays: 7,
          instruction: "As needed for wheeze",
          instructionBn: "শ্বাসকষ্টে প্রয়োজনে",
        },
      ],
    },
  ];

  const SEED_COMPLAINTS = [
    "Sore throat, mild fever for 2–3 days",
    "Routine diabetes follow-up",
    "Blood pressure check / headache",
    "Burning in chest / upper abdomen after meals",
    "Sneezing, runny nose, itchy eyes",
    "Wheeze / shortness of breath",
    "Cough with sputum for 5 days",
    "Fever and body ache",
    "Lower abdominal pain",
    "Joint pain — knees",
    "ANC visit",
    "Chest pain on exertion",
    "Diarrhoea for 2 days",
    "Skin rash / itching",
    "Dizziness / vertigo",
  ];

  const SEED_DIAGNOSES = [
    "Acute pharyngitis / upper respiratory tract infection",
    "Type 2 Diabetes Mellitus — stable",
    "Essential hypertension — review",
    "Gastroesophageal reflux / dyspepsia",
    "Allergic rhinitis",
    "Bronchial asthma — acute exacerbation",
    "Acute gastroenteritis",
    "Osteoarthritis — knees",
    "Migraine",
    "Hypothyroidism — controlled",
    "COPD — stable",
    "Urinary tract infection",
    "Viral fever",
    "Anxiety disorder",
    "Pregnancy — routine ANC",
  ];

  function templates() {
    return TEMPLATES.slice();
  }

  function templateById(id) {
    return TEMPLATES.find((t) => t.id === id) || null;
  }

  function uniquePush(list, value, max) {
    const v = String(value || "").trim();
    if (!v) return list;
    const next = [v, ...list.filter((x) => x.toLowerCase() !== v.toLowerCase())];
    return next.slice(0, max || 40);
  }

  function suggestPhrases(kind, query, extras) {
    const q = String(query || "").trim().toLowerCase();
    const seed = kind === "diagnosis" ? SEED_DIAGNOSES : SEED_COMPLAINTS;
    const learned =
      kind === "diagnosis"
        ? (extras && extras.diagnoses) || []
        : (extras && extras.complaints) || [];
    const pool = uniquePush([...learned, ...seed], "", 80).filter(Boolean);
    if (!q) return pool.slice(0, 8);
    return pool.filter((p) => p.toLowerCase().includes(q)).slice(0, 8);
  }

  global.ClinicalOSRxTemplates = {
    templates,
    templateById,
    suggestPhrases,
    SEED_COMPLAINTS,
    SEED_DIAGNOSES,
  };
})(window);
