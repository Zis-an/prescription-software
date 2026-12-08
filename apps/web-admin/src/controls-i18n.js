const LANG_KEY = "cos.admin.lang";

/** @returns {"en"|"bn"} */
export function getAdminLang() {
  return localStorage.getItem(LANG_KEY) === "bn" ? "bn" : "en";
}

/** @param {"en"|"bn"} lang */
export function setAdminLang(lang) {
  const next = lang === "bn" ? "bn" : "en";
  localStorage.setItem(LANG_KEY, next);
  document.documentElement.lang = next === "bn" ? "bn" : "en";
  return next;
}

const COPY = {
  en: {
    title: "Super controls",
    subtitle: "Clinic-wide levers. Doctor / assistant panels refresh on next load.",
    also: "Also:",
    usersLock: "Users lock",
    drugLock: "Drug lock",
    chambers: "Chambers",
    save: "Save controls",
    saved: "Saved — panels pick this up on next load / refresh.",
    howTitle: "How to use",
    overallHow:
      "Change a section → Save controls → refresh doctor desktop/web (and assistant if needed). Unchecked features stay locked until you check them again.",
    appearance: {
      title: "Appearance",
      blurb: "Doctor brand colors",
      how: "1. Pick Brand, Soft, and Hover. 2. Save controls. 3. Refresh the doctor app — buttons and chips use the new colors.",
    },
    clinicStatus: {
      title: "Clinic status",
      blurb: "Banner, maintenance, Rx limit",
      how: "1. Turn on Maintenance for a strong warning banner. 2. Optional banner text shows on doctor & assistant. 3. Max Rx lines limits medicines per prescription after Save.",
      maintenance: "Maintenance mode",
      banner: "Banner message",
      maxRx: "Max Rx lines",
      bannerPh: "Optional clinic-wide notice",
    },
    pharma: {
      title: "Pharma spotlight",
      blurb: "Doctor-only screen branding (large image) + search boost by company. Not printed on the prescription pad.",
      how: "1. Enable placement and set Image URL + Company (DGDA company string). 2. Choose All doctors or Selected doctors and tick bound doctors. 3. Save — bound doctors see the product under today’s queue and that company’s brands float to the top of medicine search. Never on print/share.",
      enable: "Enable partner product placement",
      eyebrow: "Eyebrow",
      productTitle: "Product title",
      caption: "Caption",
      imageUrl: "Image URL (required for spotlight)",
      linkUrl: "Click-through URL",
      company: "Pharma company (search boost)",
      companyHint: "Must match Medicine.company (e.g. Square, Beximco). Bound doctors see these brands first in search.",
      companyPh: "e.g. Square",
      target: "Who can see it / get search boost",
      targetAll: "All doctors",
      targetSelected: "Selected doctors only",
      doctors: "Bind doctors",
      doctorsHint: "Tick the doctors for this paid placement. Others will not see the image or get company search boost.",
      noDoctors: "No doctor users yet — create doctors under Users first.",
    },
    doctorFeatures: {
      title: "Doctor features",
      blurb: "Unchecked = locked for doctors",
      how: "1. Uncheck any feature to lock it clinic-wide. 2. Save controls. 3. Refresh doctor — locked tools hide or refuse the action.",
      flags: {
        helperEnabled: "Helper",
        helperDiagnoseEnabled: "Diagnose",
        libraryEnabled: "Library",
        dictationEnabled: "Mic dictation",
        anatomy3dEnabled: "3D Anatomy",
        medicineSearchEnabled: "Medicine search",
        prescriptionSignEnabled: "Rx sign",
        printEnabled: "Pad print",
        shareEnabled: "Share / SMS",
      },
    },
    clinicOps: {
      title: "Clinic ops",
      blurb: "Front-desk & sync",
      how: "1. Uncheck registration, queue, or sync push to freeze that op. 2. Add comma-separated blocklist terms to hide matching drugs from search. 3. Save, then test on assistant desk or doctor search.",
      flags: {
        patientRegisterEnabled: "Patient registration",
        queueEnabled: "Queue intake / status",
        syncPushEnabled: "Offline sync push",
      },
      blocklist: "Search blocklist",
      blocklistHint: "Matching query or brand/generic returns no search hits.",
      blocklistPh: "tramadol, brand-x — comma-separated",
    },
  },
  bn: {
    title: "সুপার কন্ট্রোলস",
    subtitle: "ক্লিনিক-ব্যাপী নিয়ন্ত্রণ। ডাক্তার / অ্যাসিস্ট্যান্ট প্যানেল পরবর্তী লোডে আপডেট হয়।",
    also: "আরো:",
    usersLock: "ইউজার লক",
    drugLock: "ওষুধ লক",
    chambers: "চেম্বার",
    save: "কন্ট্রোল সেভ করুন",
    saved: "সেভ হয়েছে — পরবর্তী লোড/রিফ্রেশ এ প্যানেলে দেখা যাবে।",
    howTitle: "ব্যবহার প্রক্রিয়া",
    overallHow:
      "সেকশন পরিবর্তন করুন → Save চাপুন → ডাক্তার ডেস্কটপ/ওয়েব (প্রয়োজনে অ্যাসিস্ট্যান্ট) রিফ্রেশ করুন। আনচেক ফিচার আবার চেক না করা পর্যন্ত লক থাকে।",
    appearance: {
      title: "চেহারা / রং",
      blurb: "ডাক্তার অ্যাপের ব্র্যান্ড রং",
      how: "১. Brand, Soft ও Hover বেছে নিন। ২. Save controls চাপুন। ৩. ডাক্তার অ্যাপ রিফ্রেশ করলে বাটন ও চিপে নতুন রং দেখাবে।",
    },
    clinicStatus: {
      title: "ক্লিনিক স্ট্যাটাস",
      blurb: "ব্যানার, মেইনটেন্যান্স, Rx সীমা",
      how: "১. Maintenance চালু করলে শক্ত সতর্ক ব্যানার দেখাবে। ২. ব্যানার লেখা ডাক্তার ও অ্যাসিস্ট্যান্টে দেখাবে। ৩. Max Rx lines সেভের পর প্রতি প্রেসক্রিপশনের ওষুধ সংখ্যা সীমিত করে।",
      maintenance: "মেইনটেন্যান্স মোড",
      banner: "ব্যানার মেসেজ",
      maxRx: "সর্বোচ্চ Rx লাইন",
      bannerPh: "ঐচ্ছিক ক্লিনিক নোটিশ",
    },
    pharma: {
      title: "ফার্মা স্পটলাইট",
      blurb: "ডাক্তার স্ক্রিনে বড় ছবি + কোম্পানি সার্চ বুস্ট। প্রেসক্রিপশন প্রিন্টে যাবে না।",
      how: "১. Placement চালু করুন, Image URL ও Company দিন। ২. সব বা নির্দিষ্ট ডাক্তার বাঁধুন। ৩. সেভ — বাঁধা ডাক্তাররা কিউ-এর নিচে পণ্য দেখবেন এবং ওই কোম্পানির ব্র্যান্ড সার্চে উপরে উঠবে।",
      enable: "পার্টনার পণ্য প্লেসমেন্ট চালু",
      eyebrow: "উপরের লেবেল",
      productTitle: "পণ্যের নাম",
      caption: "ক্যাপশন",
      imageUrl: "ছবির URL (স্পটলাইটের জন্য আবশ্যক)",
      linkUrl: "ক্লিক URL",
      company: "ফার্মা কোম্পানি (সার্চ বুস্ট)",
      companyHint: "Medicine.company-এর সাথে মিল রাখুন (যেমন Square)। বাঁধা ডাক্তারদের সার্চে এগুলো আগে আসবে।",
      companyPh: "যেমন Square",
      target: "কে দেখবে / সার্চ বুস্ট পাবে",
      targetAll: "সব ডাক্তার",
      targetSelected: "শুধু নির্বাচিত ডাক্তার",
      doctors: "ডাক্তার বাঁধুন",
      doctorsHint: "পেইড প্লেসমেন্টের ডাক্তারদের টিক দিন। অন্যরা ছবি বা কোম্পানি সার্চ বুস্ট পাবেন না।",
      noDoctors: "এখনো কোনো ডাক্তার নেই — আগে Users থেকে তৈরি করুন।",
    },
    doctorFeatures: {
      title: "ডাক্তার ফিচার",
      blurb: "আনচেক = ডাক্তারদের জন্য লক",
      how: "১. যে ফিচার লক করতে চান সেটি আনচেক করুন। ২. Save চাপুন। ৩. ডাক্তার অ্যাপ রিফ্রেশ — লক করা টুল লুকাবে বা কাজ করবে না।",
      flags: {
        helperEnabled: "হেল্পার",
        helperDiagnoseEnabled: "ডায়াগনোজ",
        libraryEnabled: "লাইব্রেরি",
        dictationEnabled: "মাইক ডিকটেশন",
        anatomy3dEnabled: "৩ডি অ্যানাটমি",
        medicineSearchEnabled: "ওষুধ সার্চ",
        prescriptionSignEnabled: "Rx সাইন",
        printEnabled: "প্যাড প্রিন্ট",
        shareEnabled: "শেয়ার / SMS",
      },
    },
    clinicOps: {
      title: "ক্লিনিক অপস",
      blurb: "ফ্রন্ট-ডেস্ক ও সিঙ্ক",
      how: "১. Registration / queue / sync আনচেক করলে সেই অপ বন্ধ হবে। ২. Blocklist টার্ম দিলে মিল থাকা ওষুধ সার্চে আসবে না। ৩. সেভ করে অ্যাসিস্ট্যান্ট বা ডাক্তার সার্চে যাচাই করুন।",
      flags: {
        patientRegisterEnabled: "রোগী নিবন্ধন",
        queueEnabled: "কিউ ইনটেক / স্ট্যাটাস",
        syncPushEnabled: "অফলাইন সিঙ্ক পুশ",
      },
      blocklist: "সার্চ ব্লকলিস্ট",
      blocklistHint: "কোয়েরি বা brand/generic মিললে সার্চ খালি ফেরত আসে।",
      blocklistPh: "tramadol, brand-x — কমা দিয়ে আলাদা",
    },
  },
};

export function controlsCopy(lang = getAdminLang()) {
  return COPY[lang] || COPY.en;
}
