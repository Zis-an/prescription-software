import { getAdminLang } from "./controls-i18n.js";

/** Everyday page names shown in the menu and on each page. */
export const VIEW_TITLE = {
  en: {
    dashboard: "Dashboard",
    "company-work": "Doctor journey",
    "company-calls": "Today's calls",
    "company-tickets": "Support tickets",
    "company-billing": "Company billing",
    "company-analytics": "Analytics",
    "company-staff": "Company staff",
    users: "Users",
    chambers: "Chambers",
    plans: "Plans",
    subscriptions: "Subscriptions",
    pharma: "Sponsor medicines",
    medicines: "Medicine catalog",
    presets: "Doctor word lists",
    library: "Doctor library",
    otp: "Help someone sign in",
    sync: "Fix mismatched records",
    audit: "Activity log",
    controls: "Clinic locks and settings",
    releases: "Desktop releases",
  },
  bn: {
    dashboard: "ড্যাশবোর্ড",
    "company-work": "ডাক্তারের যাত্রা",
    "company-calls": "আজকের কল",
    "company-tickets": "সাপোর্ট টিকিট",
    "company-billing": "কোম্পানি বিলিং",
    "company-analytics": "অ্যানালিটিক্স",
    "company-staff": "কোম্পানি স্টাফ",
    users: "ব্যবহারকারী",
    chambers: "চেম্বার",
    plans: "প্ল্যান",
    subscriptions: "সাবস্ক্রিপশন",
    pharma: "স্পনসর ওষুধ",
    medicines: "ওষুধের তালিকা",
    presets: "ডাক্তারের শব্দতালিকা",
    library: "ডাক্তার লাইব্রেরি",
    otp: "কাউকে সাইন ইন করতে সাহায্য",
    sync: "অমিল রেকর্ড ঠিক করুন",
    audit: "কাজের ইতিহাস",
    controls: "ক্লিনিক লক ও সেটিংস",
    releases: "ডেস্কটপ রিলিজ",
  },
};

export const NAV_GROUP = {
  en: {
    start: "Start here",
    company: "Company work",
    clinic: "Clinic setup",
    medicines: "Medicines and content",
    help: "Help and system",
  },
  bn: {
    start: "এখান থেকে শুরু",
    company: "কোম্পানির কাজ",
    clinic: "ক্লিনিক সেটআপ",
    medicines: "ওষুধ ও কনটেন্ট",
    help: "সাহায্য ও সিস্টেম",
  },
};

const BN = {
  "Clinical OS Admin": "ক্লিনিক্যাল ওএস অ্যাডমিন",
  "Clinical OS": "ক্লিনিক্যাল ওএস",
  "Bangladesh · Clinic operations": "বাংলাদেশ · ক্লিনিক পরিচালনা",
  "Every clinic. One control room.": "প্রতিটি ক্লিনিক। একটি নিয়ন্ত্রণ কক্ষ।",
  "Role-based access": "ভূমিকা অনুযায়ী প্রবেশ",
  "Clinic locks": "ক্লিনিক লক",
  "Login help": "লগইন সাহায্য",
  "Admin tools change clinic settings. Use only the account issued for your work.":
    "অ্যাডমিন টুল ক্লিনিক সেটিংস বদলায়। শুধু আপনার কাজের জন্য দেওয়া অ্যাকাউন্ট ব্যবহার করুন।",
  "Admin sign-in": "অ্যাডমিন সাইন ইন",
  "Use the email and password for this panel.": "এই প্যানেলের ইমেইল ও পাসওয়ার্ড ব্যবহার করুন।",
  "Product introduction": "পণ্য পরিচিতি",
  "Sign in with your work email. The menu then shows only the pages for your job.":
    "কাজের ইমেইল দিয়ে সাইন ইন করুন। এরপর মেনুতে শুধু আপনার কাজের পাতাগুলো দেখাবে।",
  "How to sign in": "কীভাবে সাইন ইন করবেন",
  "Super admin and platform admin can open clinic tools and company work. Sales, agent, call center, support, analytics, and billing see only their own desk. A clinic admin signs in here for that clinic only.":
    "সুপার অ্যাডমিন ও প্ল্যাটফর্ম অ্যাডমিন ক্লিনিক টুল ও কোম্পানির কাজ খুলতে পারেন। সেলস, এজেন্ট, কল সেন্টার, সাপোর্ট, অ্যানালিটিক্স ও বিলিং শুধু নিজের ডেস্ক দেখেন। ক্লিনিক অ্যাডমিন এখানে শুধু সেই ক্লিনিকের জন্য সাইন ইন করেন।",
  Email: "ইমেইল",
  Password: "পাসওয়ার্ড",
  "Sign in": "সাইন ইন",
  "Log out": "লগ আউট",
  Language: "ভাষা",
  Dashboard: "ড্যাশবোর্ড",
  "Doctor journey": "ডাক্তারের যাত্রা",
  "Today's calls": "আজকের কল",
  "Support tickets": "সাপোর্ট টিকিট",
  "Company billing": "কোম্পানি বিলিং",
  Analytics: "অ্যানালিটিক্স",
  "Company staff": "কোম্পানি স্টাফ",
  Users: "ব্যবহারকারী",
  Chambers: "চেম্বার",
  Plans: "প্ল্যান",
  Subscriptions: "সাবস্ক্রিপশন",
  "Sponsor medicines": "স্পনসর ওষুধ",
  "Pharma bind": "স্পনসর ওষুধ",
  "Medicine catalog": "ওষুধের তালিকা",
  "Doctor word lists": "ডাক্তারের শব্দতালিকা",
  "Clinical presets": "ডাক্তারের শব্দতালিকা",
  "Doctor library": "ডাক্তার লাইব্রেরি",
  "Help someone sign in": "কাউকে সাইন ইন করতে সাহায্য",
  "Login code help": "কাউকে সাইন ইন করতে সাহায্য",
  "Fix mismatched records": "অমিল রেকর্ড ঠিক করুন",
  "Sync conflicts": "অমিল রেকর্ড ঠিক করুন",
  "Activity log": "কাজের ইতিহাস",
  "Clinic locks and settings": "ক্লিনিক লক ও সেটিংস",
  "Super controls": "ক্লিনিক লক ও সেটিংস",
  "Desktop releases": "ডেস্কটপ রিলিজ",
  "Start here": "এখান থেকে শুরু",
  "Company work": "কোম্পানির কাজ",
  "Clinic setup": "ক্লিনিক সেটআপ",
  "Medicines and content": "ওষুধ ও কনটেন্ট",
  "Help and system": "সাহায্য ও সিস্টেম",
  Search: "খুঁজুন",
  Save: "সেভ",
  Cancel: "বাতিল",
  Apply: "প্রয়োগ",
  Reset: "রিসেট",
  Filter: "ফিল্টার",
  Lock: "লক",
  Unlock: "আনলক",
  Edit: "সম্পাদনা",
  Delete: "মুছুন",
  Remove: "সরান",
  Refresh: "রিফ্রেশ",
  Open: "খুলুন",
  Close: "বন্ধ",
  Add: "যোগ করুন",
  Name: "নাম",
  Role: "ভূমিকা",
  Status: "অবস্থা",
  Actions: "কাজ",
  All: "সব",
  Active: "সক্রিয়",
  Locked: "লক করা",
  Hidden: "লুকানো",
  Shown: "দেখানো",
  Visible: "দেখা যাচ্ছে",
  Draft: "খসড়া",
  Published: "প্রকাশিত",
  Pinned: "পিন করা",
  Boosted: "বাড়ানো",
  Lowered: "কমানো",
  Used: "ব্যবহৃত",
  Expired: "মেয়াদ শেষ",
  Off: "বন্ধ",
  Live: "লাইভ",
  Ready: "প্রস্তুত",
  Latest: "সর্বশেষ",
  Fallback: "বিকল্প",
  "File missing": "ফাইল নেই",
  "Not set up": "সেটআপ হয়নি",
  Unavailable: "পাওয়া যায়নি",
  None: "কিছু নেই",
  "Not set": "সেট করা হয়নি",
  "No phone": "ফোন নেই",
  "No email": "ইমেইল নেই",
  "No owner": "মালিক নেই",
  "No detail": "বিস্তারিত নেই",
  "No caption": "ক্যাপশন নেই",
  "No image": "ছবি নেই",
  "No payment": "পেমেন্ট নেই",
  "No trial": "ট্রায়াল নেই",
  "None yet": "এখনো নেই",
  Unassigned: "দায়িত্ব দেওয়া হয়নি",
  Suggested: "প্রস্তাবিত",
  "Suggested step": "প্রস্তাবিত ধাপ",
  "Next action": "পরের কাজ",
  Step: "ধাপ",
  Lead: "লিড",
  Demo: "ডেমো",
  Trial: "ট্রায়াল",
  Confirmed: "নিশ্চিত",
  Regular: "নিয়মিত",
  Irregular: "অনিয়মিত",
  Churned: "ছেড়ে গেছে",
  "Won back": "ফিরে এসেছে",
  "In progress": "চলছে",
  Done: "শেষ",
  "Waiting for payment": "পেমেন্টের অপেক্ষা",
  "Past due": "মেয়াদ পেরিয়ে গেছে",
  Cancelled: "বাতিল",
  Paid: "পেইড",
  Failed: "ব্যর্থ",
  Started: "শুরু হয়েছে",
  "Needs review": "পর্যালোচনা দরকার",
  "Do this next": "এখন এগুলো করুন",
  "Nothing urgent. Use the left menu for other work.": "জরুরি কিছু নেই। অন্য কাজের জন্য বাঁদিকের মেনু ব্যবহার করুন।",
  "Open page": "পাতা খুলুন",
  "Super admin": "সুপার অ্যাডমিন",
  Admin: "অ্যাডমিন",
  Doctor: "ডাক্তার",
  Assistant: "অ্যাসিস্ট্যান্ট",
  Patient: "রোগী",
  Pharmacist: "ফার্মাসিস্ট",
  Sales: "সেলস",
  Agent: "এজেন্ট",
  "Call center": "কল সেন্টার",
  Support: "সাপোর্ট",
  Billing: "বিলিং",
  "Page size": "পাতার আকার",
  Show: "দেখান",
  Kind: "ধরন",
  "All roles": "সব ভূমিকা",
  "All kinds": "সব ধরন",
  "Active codes": "সক্রিয় কোড",
  Acknowledged: "দেখা হয়েছে",
  Closed: "বন্ধ",
  Acknowledge: "দেখেছি",
  Seen: "দেখেছি",
  Reopen: "আবার খুলুন",
  When: "কখন",
  Issue: "সমস্যা",
  Record: "রেকর্ড",
  Reason: "কারণ",
  Note: "নোট",
  Patient: "রোগী",
  Diagnosis: "রোগ নির্ণয়",
  Created: "তৈরি",
  Verify: "যাচাই",
  Clinic: "ক্লিনিক",
  Plan: "প্ল্যান",
  Amount: "পরিমাণ",
  Reference: "রেফারেন্স",
  "Paid until": "পেইড পর্যন্ত",
  Phone: "ফোন",
  "Why call": "কেন কল",
  "Follow-up": "ফলো-আপ",
  Owner: "দায়িত্বপ্রাপ্ত",
  Job: "কাজ",
  "Sign-in": "সাইন ইন",
  "Referral code": "রেফারেল কোড",
  "Full name": "পূর্ণ নাম",
  Subject: "বিষয়",
  Detail: "বিস্তারিত",
  "Doctor name": "ডাক্তারের নাম",
  "Clinic name": "ক্লিনিকের নাম",
  "Save lead": "লিড সেভ",
  "Save call": "কল সেভ",
  "Add a lead": "লিড যোগ করুন",
  "Add staff": "স্টাফ যোগ করুন",
  "Create staff": "স্টাফ তৈরি",
  "New ticket": "নতুন টিকিট",
  "Open ticket": "টিকিট খুলুন",
  Account: "অ্যাকাউন্ট",
  "Take this lead": "এই লিড নিন",
  "Confirm payment": "পেমেন্ট নিশ্চিত",
  Directory: "তালিকা",
  "Create plan": "প্ল্যান তৈরি",
  "Register URL": "ইউআরএল নিবন্ধন",
  "Publish update": "আপডেট প্রকাশ",
  "Email / Phone": "ইমেইল / ফোন",
  "(you)": "(আপনি)",
  "Today's desk": "আজকের ডেস্ক",
  "A lead is a doctor who is not on a trial yet.": "লিড মানে এমন ডাক্তার যিনি এখনো ট্রায়ালে নেই।",
  "A quick look at people, chambers, medicines, and today's prescriptions.":
    "মানুষ, চেম্বার, ওষুধ ও আজকের প্রেসক্রিপশনের দ্রুত ছবি।",
  "See what needs attention, then open the page that does that job.":
    "কোন কাজে মনোযোগ দরকার দেখুন, তারপর সেই পাতা খুলুন।",
  "The first list is work that is waiting. The numbers below are clinic totals. Use the left menu if you already know the page.":
    "প্রথম তালিকা হলো অপেক্ষমাণ কাজ। নিচের সংখ্যাগুলো ক্লিনিকের মোট। পাতা জানা থাকলে বাঁদিকের মেনু ব্যবহার করুন।",
  "Start with the people who need a call, a ticket, or a follow-up today.":
    "আজ যাদের কল, টিকিট বা ফলো-আপ দরকার, তাদের দিয়ে শুরু করুন।",
  "Each number is how many doctors are on that step. Open Doctor journey to work a record. Changing a step does not lock the clinic app.":
    "প্রতিটি সংখ্যা বলে কতজন ডাক্তার সেই ধাপে আছেন। রেকর্ড নিয়ে কাজ করতে ডাক্তারের যাত্রা খুলুন। ধাপ বদলালে ক্লিনিক অ্যাপ লক হয় না।",
  "Find the doctor, open the record, then save the next step.":
    "ডাক্তার খুঁজে রেকর্ড খুলুন, তারপর পরের ধাপ সেভ করুন।",
  "The path is Lead, Demo, Trial, Confirmed, Regular, Irregular, Churned, Won back. Open a row to change the step, set a follow-up, or log a call. This step is separate from clinic login.":
    "পথ হলো লিড, ডেমো, ট্রায়াল, নিশ্চিত, নিয়মিত, অনিয়মিত, ছেড়ে গেছে, ফিরে এসেছে। ধাপ বদলাতে, ফলো-আপ দিতে বা কল লিখতে সারি খুলুন। এই ধাপ ক্লিনিক লগইন থেকে আলাদা।",
  "Open a row, call the doctor, then save what happened.":
    "সারি খুলুন, ডাক্তারকে কল করুন, তারপর কী হয়েছে সেভ করুন।",
  "This list shows new leads, trial days 2, 7, and 12, irregular clinics, churn follow-up, and any follow-up date that is due today.":
    "এই তালিকায় নতুন লিড, ট্রায়ালের ২, ৭ ও ১২তম দিন, অনিয়মিত ক্লিনিক, ছেড়ে যাওয়ার ফলো-আপ, এবং আজকের বকেয়া ফলো-আপ তারিখ থাকে।",
  "Open tickets are shown first. Update the status after you help.":
    "খোলা টিকিট আগে দেখায়। সাহায্যের পর অবস্থা আপডেট করুন।",
  "Use a ticket for login help, setup, or training. Link the doctor so Account can show the clinic owner and the last signed-in device.":
    "লগইন সাহায্য, সেটআপ বা প্রশিক্ষণের জন্য টিকিট ব্যবহার করুন। ডাক্তার যুক্ত করলে অ্যাকাউন্ট ক্লিনিক মালিক ও শেষ সাইন-ইন ডিভাইস দেখাবে।",
  "Confirm a payment after the money is received. Plan prices stay on the Plans page.":
    "টাকা পাওয়ার পর পেমেন্ট নিশ্চিত করুন। প্ল্যানের দাম প্ল্যান পাতায় থাকে।",
  "Waiting for payment and past due clinics can be confirmed here. Confirming starts or renews the clinic plan. This does not change the doctor journey step by itself.":
    "পেমেন্টের অপেক্ষায় থাকা ও মেয়াদোত্তীর্ণ ক্লিনিক এখানে নিশ্চিত করা যায়। নিশ্চিত করলে ক্লিনিক প্ল্যান চালু বা নবায়ন হয়। এতে ডাক্তারের যাত্রার ধাপ নিজে থেকে বদলায় না।",
  "These people work for the company. They are not clinic doctors or assistants.":
    "এরা কোম্পানির মানুষ। এরা ক্লিনিকের ডাক্তার বা অ্যাসিস্ট্যান্ট নন।",
  "Choose the job first. Sales manager can see every lead. An agent gets a referral code. Leave the referral code empty and the system will make one.":
    "আগে কাজ বেছে নিন। সেলস ম্যানেজার সব লিড দেখতে পারেন। এজেন্ট রেফারেল কোড পান। খালি রাখলে সিস্টেম একটি বানাবে।",
  "Totals only. This page does not show patient names or clinic phone numbers.":
    "শুধু মোট সংখ্যা। এই পাতায় রোগীর নাম বা ক্লিনিকের ফোন নেই।",
  "Use these totals to see growth, trial movement, and churn. Open a clinic record from another desk if you need a name.":
    "বৃদ্ধি, ট্রায়াল চলাচল ও ছেড়ে যাওয়া দেখতে এই মোটগুলো ব্যবহার করুন। নাম লাগলে অন্য ডেস্ক থেকে ক্লিনিক রেকর্ড খুলুন।",
  "Find a person, then lock the account, set a password, or assign chambers.":
    "ব্যক্তিকে খুঁজুন, তারপর অ্যাকাউন্ট লক করুন, পাসওয়ার্ড দিন, বা চেম্বার দিন।",
  "Lock stops sign-in until you Unlock. Password sets a new login password. Doctors and assistants need at least one chamber. Company staff such as Sales belong on Company staff, not on a clinic doctor account.":
    "লক করলে আনলক না করা পর্যন্ত সাইন ইন বন্ধ। পাসওয়ার্ড নতুন লগইন পাসওয়ার্ড দেয়। ডাক্তার ও অ্যাসিস্ট্যান্টের অন্তত একটি চেম্বার লাগে। সেলসের মতো কোম্পানি স্টাফ কোম্পানি স্টাফ পাতায় থাকেন, ক্লিনিক ডাক্তার অ্যাকাউন্টে নয়।",
  "Search by chamber, doctor, clinic, address, or phone.":
    "চেম্বার, ডাক্তার, ক্লিনিক, ঠিকানা বা ফোন দিয়ে খুঁজুন।",
  "Several chambers can share the name Default chamber. The clinic and doctor columns tell them apart. If a doctor allows location, the app can switch to the nearest chamber. Add the map location and how far away still counts as this chamber.":
    "কয়েকটি চেম্বারের নাম Default chamber হতে পারে। ক্লিনিক ও ডাক্তার কলাম আলাদা করে চেনায়। ডাক্তার লোকেশন দিলে অ্যাপ নিকটতম চেম্বারে যেতে পারে। মানচিত্রের অবস্থান ও কত দূর পর্যন্ত এই চেম্বার ধরা হবে তা যোগ করুন।",
  "These are the plans a clinic can buy. Prices are in taka.":
    "এগুলো ক্লিনিক কিনতে পারে এমন প্ল্যান। দাম টাকায়।",
  "Create a plan, set the price and the features it includes, then leave it Active so the store can show it. A clinic on that plan uses those features. Checkout uses SSLCommerz.":
    "প্ল্যান তৈরি করুন, দাম ও ফিচার দিন, তারপর সক্রিয় রাখুন যাতে স্টোর দেখাতে পারে। সেই প্ল্যানের ক্লিনিক সেই ফিচার ব্যবহার করে। চেকআউট SSLCommerz ব্যবহার করে।",
  "One plan covers the whole clinic. Search the clinic, then confirm or extend the plan.":
    "একটি প্ল্যান পুরো ক্লিনিক ঢাকে। ক্লিনিক খুঁজে প্ল্যান নিশ্চিত বা বাড়ান।",
  "Search the clinic, open the row, then confirm or extend the plan. Waiting for payment means the clinic has not finished checkout. Past due means the paid period has ended.":
    "ক্লিনিক খুঁজুন, সারি খুলুন, তারপর প্ল্যান নিশ্চিত বা বাড়ান। পেমেন্টের অপেক্ষা মানে ক্লিনিক চেকআউট শেষ করেনি। মেয়াদ পেরিয়েছে মানে পেইড সময় শেষ।",
  "Pin a sponsor brand so it appears first when that doctor searches.":
    "স্পনসর ব্র্যান্ড পিন করুন, যাতে সেই ডাক্তার খুঁজলে সেটি আগে আসে।",
  "Pin as many catalog products as you need to each doctor. Searching a bound brand or its generic puts that medicine first — even if they typed a rival brand. One doctor can have Amodis, Seclo, and more.":
    "প্রতি ডাক্তারের জন্য যতগুলো ক্যাটালগ পণ্য দরকার পিন করুন। বাঁধা ব্র্যান্ড বা তার জেনেরিক খুঁজলে সেই ওষুধ আগে আসে — প্রতিদ্বন্দ্বী ব্র্যান্ড টাইপ করলেও। এক ডাক্তারের Amodis, Seclo ও আরও থাকতে পারে।",
  "Search a medicine, then change how high it appears in doctor search.":
    "ওষুধ খুঁজুন, তারপর ডাক্তারের সার্চে কত উপরে দেখাবে তা বদলান।",
  "Browse the catalog. Only a Super admin can change ranking or hide a medicine.":
    "তালিকা দেখুন। শুধু সুপার অ্যাডমিন র‍্যাঙ্কিং বদলাতে বা ওষুধ লুকাতে পারেন।",
  "A higher search boost shows first. Hide removes the medicine from doctor search. Update the catalog from DGDA adds new official medicines and keeps your ranking.":
    "বেশি সার্চ বুস্ট আগে দেখায়। লুকানো মানে ডাক্তারের সার্চ থেকে সরানো। DGDA থেকে তালিকা আপডেট নতুন সরকারি ওষুধ যোগ করে এবং আপনার র‍্যাঙ্কিং রাখে।",
  "You can search and read the catalog. Ranking, hide, and DGDA update stay with Super admin.":
    "আপনি তালিকা খুঁজে পড়তে পারেন। র‍্যাঙ্কিং, লুকানো ও DGDA আপডেট সুপার অ্যাডমিনের কাজ।",
  "These are the lists doctors pick from in each prescription section.":
    "এগুলো সেই তালিকা যেখান থেকে ডাক্তার প্রেসক্রিপশনের প্রতিটি অংশে বেছে নেন।",
  "A higher score shows first. Hide a term to keep it off the doctor list. Doctors pick up changes on the next sign-in or within 6 hours. Terms, Groups, Dose rules, Doctor pin, and Settings are tabs on this page.":
    "বেশি স্কোর আগে দেখায়। শব্দ লুকালে ডাক্তারের তালিকায় থাকে না। ডাক্তার পরের সাইন-ইনে বা ৬ ঘণ্টার মধ্যে পরিবর্তন পান। শব্দ, গ্রুপ, ডোজ নিয়ম, ডাক্তার পিন ও সেটিংস এই পাতার ট্যাব।",
  "Find an article, then edit, publish, or unpublish it.":
    "লেখা খুঁজুন, তারপর সম্পাদনা, প্রকাশ বা অপ্রকাশ করুন।",
  "Doctors only see published items under Library. A draft stays hidden until you publish it.":
    "ডাক্তার লাইব্রেরিতে শুধু প্রকাশিত লেখা দেখেন। খসড়া প্রকাশ না করা পর্যন্ত লুকানো থাকে।",
  "Search the person, then read an Active code and tell them that number.":
    "ব্যক্তিকে খুঁজুন, তারপর সক্রিয় কোড পড়ে সেই নম্বর তাদের বলুন।",
  "Used or expired codes will not sign them in. Ask them to request a new code if none is Active. A clinic admin sees only the last two digits.":
    "ব্যবহৃত বা মেয়াদোত্তীর্ণ কোড সাইন ইন করাবে না। সক্রিয় কোড না থাকলে নতুন কোড চাইতে বলুন। ক্লিনিক অ্যাডমিন শুধু শেষ দুই অঙ্ক দেখেন।",
  "These are records that two devices changed differently.":
    "এগুলো এমন রেকর্ড যা দুটি ডিভাইস আলাদাভাবে বদলেছে।",
  "Seen means you have looked at it. Close means it is settled. Neither button changes the patient record. A closed case can be reopened.":
    "দেখেছি মানে আপনি দেখেছেন। বন্ধ মানে বিষয়টি মিটেছে। কোনো বোতাম রোগীর রেকর্ড বদলায় না। বন্ধ কেস আবার খোলা যায়।",
  "Who changed what, newest first.": "কে কী বদলেছেন, নতুন আগে।",
  "Who changed what, newest first. Older rows are cleared automatically so this list stays small.":
    "কে কী বদলেছেন, নতুন আগে। পুরনো সারি নিজে থেকে মুছে যায়, যাতে এই তালিকা ছোট থাকে।",
  "Search by person, action, or record. This list is a history. It does not undo a change. Sync activity is kept for 30 days. Other activity is kept for 1 year. Account-creation records stay, because the clinic uses them to know who added an assistant.":
    "ব্যক্তি, কাজ বা রেকর্ড দিয়ে খুঁজুন। এই তালিকা ইতিহাস। এটি কোনো পরিবর্তন ফেরায় না। সিঙ্কের কাজ ৩০ দিন রাখা হয়। অন্য কাজ ১ বছর রাখা হয়। অ্যাকাউন্ট তৈরির রেকর্ড থাকে, কারণ ক্লিনিক তা দিয়ে জানে কে অ্যাসিস্ট্যান্ট যোগ করেছেন।",
  "Search by person, action, or record. This list is a history. It does not undo a change.":
    "ব্যক্তি, কাজ বা রেকর্ড দিয়ে খুঁজুন। এই তালিকা ইতিহাস। এটি কোনো পরিবর্তন ফেরায় না।",
  "Publish a Windows build so installed doctor apps can update, and the store can offer the download.":
    "একটি উইন্ডোজ বিল্ড প্রকাশ করুন যাতে ইনস্টল করা ডাক্তার অ্যাপ আপডেট পায়, এবং স্টোর ডাউনলোড দিতে পারে।",
  "Clinic-wide locks and settings. Doctor and assistant screens pick this up on the next load.":
    "পুরো ক্লিনিকের লক ও সেটিংস। ডাক্তার ও অ্যাসিস্ট্যান্ট স্ক্রিন পরের লোডে এটি নেয়।",
  "Only a Super admin can pin a product for doctor search.": "শুধু সুপার অ্যাডমিন ডাক্তারের সার্চে পণ্য পিন করতে পারেন।",
  "Only a Super admin can change clinic-wide colors, feature locks, and search blocklists.":
    "শুধু সুপার অ্যাডমিন পুরো ক্লিনিকের রং, ফিচার লক ও সার্চ ব্লকলিস্ট বদলাতে পারেন।",
  "Only a Super admin can manage subscription plans and pricing.":
    "শুধু সুপার অ্যাডমিন সাবস্ক্রিপশন প্ল্যান ও দাম চালাতে পারেন।",
  "Only a Super admin can activate clinic subscriptions.": "শুধু সুপার অ্যাডমিন ক্লিনিক সাবস্ক্রিপশন চালু করতে পারেন।",
  "Only a Super admin can publish installer files.": "শুধু সুপার অ্যাডমিন ইনস্টলার ফাইল প্রকাশ করতে পারেন।",
  "This page is not in the current client package. Use Sponsor medicines for partner placement.":
    "এই পাতা বর্তমান ক্লায়েন্ট প্যাকেজে নেই। পার্টনার প্লেসমেন্টের জন্য স্পনসর ওষুধ ব্যবহার করুন।",
  "Admin role required": "অ্যাডমিন ভূমিকা দরকার",
  "Session expired — sign in again": "সেশন শেষ — আবার সাইন ইন করুন",
  "Request failed": "অনুরোধ ব্যর্থ হয়েছে",
  "Not allowed": "অনুমতি নেই",
  "Try again": "আবার চেষ্টা করুন",
  "Loading…": "লোড হচ্ছে…",
  "Loading prescriptions…": "প্রেসক্রিপশন লোড হচ্ছে…",
  "No users match this filter.": "এই ফিল্টারে কোনো ব্যবহারকারী মেলেনি।",
  "No chambers match this search.": "এই সার্চে কোনো চেম্বার মেলেনি।",
  "No library articles match this search.": "এই সার্চে কোনো লাইব্রেরি লেখা মেলেনি।",
  "No subscriptions match these filters.": "এই ফিল্টারে কোনো সাবস্ক্রিপশন মেলেনি।",
  "No payments match these filters.": "এই ফিল্টারে কোনো পেমেন্ট মেলেনি।",
  "No login codes match this search.": "এই সার্চে কোনো লগইন কোড মেলেনি।",
  "No doctors match this filter. Add a lead, or clear the search.":
    "এই ফিল্টারে কোনো ডাক্তার মেলেনি। লিড যোগ করুন, অথবা সার্চ মুছুন।",
  "No calls are due today.": "আজ কোনো কল বাকি নেই।",
  "No tickets yet. Use New ticket when a clinic asks for help.":
    "এখনো কোনো টিকিট নেই। ক্লিনিক সাহায্য চাইলে নতুন টিকিট ব্যবহার করুন।",
  "No subscriptions yet.": "এখনো কোনো সাবস্ক্রিপশন নেই।",
  "No payments yet.": "এখনো কোনো পেমেন্ট নেই।",
  "No company staff yet. Add the first person with Add staff.":
    "এখনো কোনো কোম্পানি স্টাফ নেই। প্রথম জনকে স্টাফ যোগ করুন দিয়ে যোগ করুন।",
  "No open mismatched records.": "কোনো খোলা অমিল রেকর্ড নেই।",
  "No open sync issues.": "কোনো খোলা অমিল রেকর্ড নেই।",
  "No prescriptions in this date range.": "এই তারিখের মধ্যে কোনো প্রেসক্রিপশন নেই।",
  "No prescriptions in this date range. Complete the assistant → doctor clinic-day loop.":
    "এই তারিখের মধ্যে কোনো প্রেসক্রিপশন নেই।",
  "No plans yet — create one to list it in the store.": "এখনো কোনো প্ল্যান নেই — স্টোরে দেখাতে একটি তৈরি করুন।",
  "No releases published.": "কোনো রিলিজ প্রকাশ হয়নি।",
  "Calls due": "বাকি কল",
  "Open tickets": "খোলা টিকিট",
  Leads: "লিড",
  Trials: "ট্রায়াল",
  "Open journey": "যাত্রা খুলুন",
  "Company work on the dashboard": "ড্যাশবোর্ডে কোম্পানির কাজ",
  "These counts are for the doctor journey. Open Doctor journey to work a record. Today's calls lists who needs a call.":
    "এই সংখ্যাগুলো ডাক্তারের যাত্রার। রেকর্ড নিয়ে কাজ করতে ডাক্তারের যাত্রা খুলুন। আজকের কল বলে কাকে কল করতে হবে।",
  "Active users · সক্রিয় ইউজার": "সক্রিয় ব্যবহারকারী",
  "Chambers · চেম্বার": "চেম্বার",
  "Medicines · ওষুধ": "ওষুধ",
  "Signed today · আজ সাইন": "আজ সাইন",
  "Open conflicts · খোলা Conflict": "খোলা অমিল রেকর্ড",
  "Mismatched records": "অমিল রেকর্ড",
  "See what needs attention, then open the page that does that job.":
    "কোন কাজে মনোযোগ দরকার দেখুন, তারপর সেই পাতা খুলুন।",
  "The first list is work that is waiting. The numbers below are clinic totals. Use the left menu if you already know the page.":
    "প্রথম তালিকা হলো অপেক্ষমাণ কাজ। নিচের সংখ্যাগুলো ক্লিনিকের মোট। পাতা জানা থাকলে বাঁদিকের মেনু ব্যবহার করুন।",
  "Start with the people who need a call, a ticket, or a follow-up today.":
    "আজ যাদের কল, টিকিট বা ফলো-আপ দরকার, তাদের দিয়ে শুরু করুন।",
  "Nothing urgent. Use the left menu for other work.": "জরুরি কিছু নেই। অন্য কাজের জন্য বাঁদিকের মেনু ব্যবহার করুন।",
  "No open mismatched records.": "কোনো খোলা অমিল রেকর্ড নেই।",
  "Open Users and assign at least one chamber so they can work.":
    "ব্যবহারকারী খুলুন এবং কাজ করতে অন্তত একটি চেম্বার দিন।",
  "Two devices saved different copies. Open Fix mismatched records and mark each one seen or closed.":
    "দুটি ডিভাইস আলাদা কপি সেভ করেছে। অমিল রেকর্ড ঠিক করুন খুলে প্রতিটি দেখেছি বা বন্ধ করুন।",
  "Shared prescriptions failed after several tries. Open Chambers and check messaging status.":
    "কয়েকবার চেষ্টার পর শেয়ার করা প্রেসক্রিপশন যায়নি। চেম্বার খুলে মেসেজের অবস্থা দেখুন।",
  "Open Today's calls, speak to the doctor, then save what happened.":
    "আজকের কল খুলুন, ডাক্তারের সাথে কথা বলুন, তারপর কী হয়েছে সেভ করুন।",
  "Open Support tickets and update the status after you help.":
    "সাপোর্ট টিকিট খুলুন এবং সাহায্যের পর অবস্থা আপডেট করুন।",
  "This clinic has not paid yet. Open Subscriptions and mark it paid.":
    "এই ক্লিনিক এখনো পেমেন্ট করেনি। সাবস্ক্রিপশন খুলে পেইড চিহ্নিত করুন।",
  "Open Doctor journey, call the doctor, and book a demo.":
    "ডাক্তারের যাত্রা খুলুন, ডাক্তারকে কল করুন, এবং ডেমো বুক করুন।",
  "Check clinics that have not paid yet": "যে ক্লিনিক এখনো পেমেন্ট করেনি তাদের দেখুন",
  "Open Company billing and confirm a payment after the money is received.":
    "কোম্পানি বিলিং খুলুন এবং টাকা পাওয়ার পর পেমেন্ট নিশ্চিত করুন।",
  "One plan covers the whole clinic. Search the clinic, then confirm or extend the plan. Payment is in practice mode.":
    "একটি প্ল্যান পুরো ক্লিনিক ঢাকে। ক্লিনিক খুঁজে প্ল্যান নিশ্চিত বা বাড়ান। পেমেন্ট প্র্যাকটিস মোডে।",
  "One plan covers the whole clinic. Search the clinic, then confirm or extend the plan. Payment is in live mode.":
    "একটি প্ল্যান পুরো ক্লিনিক ঢাকে। ক্লিনিক খুঁজে প্ল্যান নিশ্চিত বা বাড়ান। পেমেন্ট লাইভ মোডে।",
  "Seen note (optional)": "দেখেছি নোট (ঐচ্ছিক)",
  "Could not load sponsor medicines": "স্পনসর ওষুধ লোড হয়নি",
  "Unsent messages · না-পাঠানো মেসেজ": "না-পাঠানো মেসেজ",
  "Accounts that can sign in now. Locked users are not counted.":
    "যে অ্যাকাউন্ট এখন সাইন ইন করতে পারে। লক করা ব্যবহারকারী গোনা হয় না।",
  "Registered chamber locations where doctors see patients.": "যে চেম্বারে ডাক্তার রোগী দেখেন।",
  "Catalogue size. Hover this card to open medicine-system cards.":
    "তালিকার আকার। ওষুধের ধরন দেখতে এই কার্ডে মাউস রাখুন।",
  "Prescriptions signed on this clinic day.": "এই ক্লিনিক দিনে সাইন করা প্রেসক্রিপশন।",
  "Two devices saved different copies of the same record. Open Fix mismatched records to mark it seen or closed.":
    "দুটি ডিভাইস একই রেকর্ডের আলাদা কপি সেভ করেছে। দেখেছি বা বন্ধ করতে অমিল রেকর্ড ঠিক করুন খুলুন।",
  "Two devices saved different copies of the same record. Open Sync conflicts to mark it seen or closed.":
    "দুটি ডিভাইস একই রেকর্ডের আলাদা কপি সেভ করেছে। দেখেছি বা বন্ধ করতে অমিল রেকর্ড ঠিক করুন খুলুন।",
  "Clinic status · ক্লিনিক স্ট্যাটাস": "ক্লিনিক অবস্থা",
  "Recent prescriptions · সাম্প্রতিক প্রেসক্রিপশন": "সাম্প্রতিক প্রেসক্রিপশন",
  "Today's list is shown first. Use Filter for 3, 7, or 15 days, or 1 month. Scroll for the rest of the day.":
    "আজকের তালিকা আগে দেখায়। ৩, ৭, ১৫ দিন বা ১ মাসের জন্য ফিল্টার ব্যবহার করুন। বাকিটা দেখতে স্ক্রল করুন।",
  "Clinic status": "ক্লিনিক অবস্থা",
  "Clinic status is loading…": "ক্লিনিক অবস্থা লোড হচ্ছে…",
  "Login codes · লগইন কোড": "লগইন কোড",
  "Doctor license · BMDC": "ডাক্তার লাইসেন্স · BMDC",
  "Patient messages · রোগীর মেসেজ": "রোগীর মেসেজ",
  "Login OTP is live: a real SMS/email code is sent to the staff phone or inbox.":
    "লগইন কোড লাইভ: আসল এসএমএস বা ইমেইল কোড স্টাফের ফোন বা ইনবক্সে যায়।",
  "Practice mode: real SMS is not sent. Demo / practice login codes work so the clinic can test sign-in.":
    "প্র্যাকটিস মোড: আসল এসএমএস যায় না। ডেমো লগইন কোড দিয়ে ক্লিনিক সাইন ইন পরীক্ষা করতে পারে।",
  "Doctor BMDC numbers are checked against the live medical register.":
    "ডাক্তারের BMDC নম্বর লাইভ মেডিকেল রেজিস্টার থেকে যাচাই হয়।",
  "Format rules only: the BMDC number must look valid. The live BMDC register is not queried yet.":
    "শুধু ফরম্যাট যাচাই: BMDC নম্বর দেখতে ঠিক হতে হবে। লাইভ BMDC রেজিস্টার এখনো ডাকা হয় না।",
  "Patient SMS and WhatsApp are live and go to real phones.":
    "রোগীর এসএমএস ও হোয়াটসঅ্যাপ লাইভ এবং আসল ফোনে যায়।",
  "Practice mode: patient SMS / WhatsApp are not sent to real phones yet.":
    "প্র্যাকটিস মোড: রোগীর ফোনে এখনো আসল এসএমএস বা হোয়াটসঅ্যাপ যায় না।",
  "Patient text messages and WhatsApp are turned on and sending for real.":
    "রোগীর টেক্সট ও হোয়াটসঅ্যাপ চালু এবং আসল পাঠানো হচ্ছে।",
  "Patient text messages and WhatsApp are in practice mode — nothing is sent to real phones yet. They will go live when messaging is switched on for the clinic.":
    "রোগীর টেক্সট ও হোয়াটসঅ্যাপ প্র্যাকটিস মোডে — আসল ফোনে এখনো কিছু যায় না। ক্লিনিকের মেসেজিং চালু হলে লাইভ হবে।",
  "Online · sync ready": "অনলাইন · সিঙ্ক প্রস্তুত",
  "Online · sync degraded": "অনলাইন · সিঙ্ক দুর্বল",
  "Offline · API unreachable": "অফলাইন · সার্ভারে পৌঁছানো যায়নি",
  "Offline · API unreachable (sync paused)": "অফলাইন · সার্ভারে পৌঁছানো যায়নি",
  "Name, email, phone, BMDC…": "নাম, ইমেইল, ফোন, BMDC…",
  "Chamber, doctor, clinic, address, phone…": "চেম্বার, ডাক্তার, ক্লিনিক, ঠিকানা, ফোন…",
  "Brand, generic, or company…": "ব্র্যান্ড, জেনেরিক বা কোম্পানি…",
  "Phone, email, name, or code": "ফোন, ইমেইল, নাম বা কোড",
  "Title, summary, or tag…": "শিরোনাম, সারাংশ বা ট্যাগ…",
  "Person, action, or record…": "ব্যক্তি, কাজ বা রেকর্ড…",
  "Clinic, invite, phone, plan": "ক্লিনিক, আমন্ত্রণ, ফোন, প্ল্যান",
  "Doctor, clinic, or phone": "ডাক্তার, ক্লিনিক বা ফোন",
  "Doctor, clinic, phone, or reason": "ডাক্তার, ক্লিনিক, ফোন বা কারণ",
  "Subject, doctor, or note": "বিষয়, ডাক্তার বা নোট",
  "Name, job, email, or code": "নাম, কাজ, ইমেইল বা কোড",
  "Clinic, plan, or status": "ক্লিনিক, প্ল্যান বা অবস্থা",
  "Record, reason, or note": "রেকর্ড, কারণ বা নোট",
  "Cancel this clinic subscription?": "এই ক্লিনিক সাবস্ক্রিপশন বাতিল করবেন?",
  "Delete this library article?": "এই লাইব্রেরি লেখা মুছবেন?",
  "Delete this dose rule?": "এই ডোজ নিয়ম মুছবেন?",
  "Confirm this payment and turn the clinic plan on?": "এই পেমেন্ট নিশ্চিত করে ক্লিনিক প্ল্যান চালু করবেন?",
  "Lock (block) this account? They cannot sign in until unlocked. This does not delete the account.":
    "এই অ্যাকাউন্ট লক করবেন? আনলক না করা পর্যন্ত সাইন ইন করতে পারবেন না। অ্যাকাউন্ট মুছে যায় না।",
  "Hide this medicine from doctor search? Doctors will not find it no matter what they type.":
    "এই ওষুধ ডাক্তারের সার্চ থেকে লুকাবেন? যাই টাইপ করুক, ডাক্তার খুঁজে পাবেন না।",
  "Close without saving your changes?": "পরিবর্তন সেভ না করে বন্ধ করবেন?",
  "Using the directory": "তালিকা ব্যবহার",
  "Search by name, email, or phone. Lock blocks login until you unlock. Password sets a new login password. Assign chambers for doctors and assistants.":
    "নাম, ইমেইল বা ফোন দিয়ে খুঁজুন। লক করলে আনলক না করা পর্যন্ত লগইন বন্ধ। পাসওয়ার্ড নতুন লগইন পাসওয়ার্ড দেয়। ডাক্তার ও অ্যাসিস্ট্যান্টকে চেম্বার দিন।",
  "They can sign in with this password. Use at least 6 characters.":
    "এই পাসওয়ার্ড দিয়ে তারা সাইন ইন করতে পারবেন। কমপক্ষে ৬ অক্ষর ব্যবহার করুন।",
  "Search to add or remove chambers. Save replaces the full assignment.":
    "চেম্বার যোগ বা সরাতে খুঁজুন। সেভ পুরো বরাদ্দ বদলে দেয়।",
  "Change the name, address, fee, printed pad, and the map pin used for automatic chamber switching.":
    "নাম, ঠিকানা, ফি, ছাপানো প্যাড এবং স্বয়ংক্রিয় চেম্বার বদলের মানচিত্র পিন বদলান।",
  "Save updates this article for doctors. Cancel leaves it unchanged.":
    "সেভ করলে ডাক্তারদের জন্য এই লেখা আপডেট হয়। বাতিল করলে অপরিবর্তিত থাকে।",
  "They will sign in to this admin panel with the email and password you set.":
    "আপনার দেওয়া ইমেইল ও পাসওয়ার্ড দিয়ে তারা এই অ্যাডমিন প্যানেলে সাইন ইন করবেন।",
  "Link the doctor if you know which clinic asked for help.":
    "কোন ক্লিনিক সাহায্য চেয়েছে জানলে ডাক্তার যুক্ত করুন।",
  "A sales manager can see every lead. An agent gets a referral code.":
    "সেলস ম্যানেজার সব লিড দেখতে পারেন। এজেন্ট রেফারেল কোড পান।",
  "Adds leads, books demos, and follows trials. A sales manager sees every lead.":
    "লিড যোগ করে, ডেমো বুক করে, ট্রায়াল অনুসরণ করে। সেলস ম্যানেজার সব লিড দেখেন।",
  "Brings clinics with a referral code and sees only those clinics and commission.":
    "রেফারেল কোড দিয়ে ক্লিনিক আনে এবং শুধু সেই ক্লিনিক ও কমিশন দেখে।",
  "Works today's call list and writes the call result and follow-up date.":
    "আজকের কল তালিকা নিয়ে কাজ করে এবং কলের ফল ও ফলো-আপ তারিখ লেখে।",
  "Opens tickets for login help, setup, and training.": "লগইন সাহায্য, সেটআপ ও প্রশিক্ষণের টিকিট খোলে।",
  "Sees totals only. No patient names or clinic contact lists.":
    "শুধু মোট সংখ্যা দেখে। রোগীর নাম বা ক্লিনিকের যোগাযোগ তালিকা নয়।",
  "Checks subscriptions and confirms payments. Plan prices stay with Super admin.":
    "সাবস্ক্রিপশন দেখে ও পেমেন্ট নিশ্চিত করে। প্ল্যানের দাম সুপার অ্যাডমিনের কাছে থাকে।",
  "Name came in. Call and book a demo.": "নাম এসেছে। কল করে ডেমো বুক করুন।",
  "Demo is booked or done. Offer a trial.": "ডেমো বুক বা শেষ। ট্রায়াল দিন।",
  "Trial is running. Call on days 2, 7, and 12.": "ট্রায়াল চলছে। ২, ৭ ও ১২তম দিনে কল করুন।",
  "First payment is in. Setup and training.": "প্রথম পেমেন্ট এসেছে। সেটআপ ও প্রশিক্ষণ।",
  "Wrote prescriptions on 8 or more of the last 14 days.": "গত ১৪ দিনের ৮ বা তার বেশি দিন প্রেসক্রিপশন লিখেছেন।",
  "Active on 1 to 7 of those days. Call center checks in.": "সেই দিনগুলোর ১ থেকে ৭ দিন সক্রিয়। কল সেন্টার খোঁজ নেয়।",
  "No use for 30 days, or unpaid 15 days after expiry.": "৩০ দিন ব্যবহার নেই, অথবা মেয়াদ শেষের ১৫ দিন পরও পেমেন্ট নেই।",
  "The clinic started again after churn.": "ছেড়ে যাওয়ার পর ক্লিনিক আবার শুরু করেছে।",
  "New lead. Call and book a demo.": "নতুন লিড। কল করে ডেমো বুক করুন।",
  "Irregular use. Call center checks in.": "অনিয়মিত ব্যবহার। কল সেন্টার খোঁজ নেয়।",
  "Churned. Record the reason and try to win back.": "ছেড়ে গেছে। কারণ লিখুন এবং ফেরাতে চেষ্টা করুন।",
  "Follow-up date is due.": "ফলো-আপ তারিখ এসেছে।",
  "Open and update the record.": "রেকর্ড খুলে আপডেট করুন।",
  "Choose the current step. If the clinic stopped, write the churn reason. Follow-up is the next date someone should call.":
    "বর্তমান ধাপ বেছে নিন। ক্লিনিক থেমে গেলে ছেড়ে যাওয়ার কারণ লিখুন। ফলো-আপ হলো পরের কলের তারিখ।",
  "The suggestion uses prescription days and payment dates. You choose the step. Saving a step does not lock the clinic app.":
    "প্রস্তাব প্রেসক্রিপশনের দিন ও পেমেন্ট তারিখ দেখে হয়। ধাপ আপনি বেছে নেন। ধাপ সেভ করলে ক্লিনিক অ্যাপ লক হয় না।",
  "No suggested step yet.": "এখনো কোনো প্রস্তাবিত ধাপ নেই।",
  "Account and devices": "অ্যাকাউন্ট ও ডিভাইস",
  "No signed-in device": "কোনো সাইন-ইন ডিভাইস নেই",
  "Update this doctor": "এই ডাক্তার আপডেট",
  "Update the step": "ধাপ আপডেট",
  "Churn reason": "ছেড়ে যাওয়ার কারণ",
  "Needed when the step is Churned": "ধাপ ছেড়ে গেছে হলে দরকার",
  Notes: "নোট",
  "Log a call": "কল লিখুন",
  "What happened": "কী হয়েছে",
  "Reached, no answer, or demo booked": "পেয়েছি, ধরেননি, বা ডেমো বুক",
  "Call again on": "আবার কল করুন",
  "Call history": "কলের ইতিহাস",
  "No calls yet": "এখনো কোনো কল নেই",
  "still open": "এখনো খোলা",
  "What you did": "আপনি কী করেছেন",
  "Cannot sign in": "সাইন ইন করতে পারছেন না",
  "No linked doctor": "কোনো ডাক্তার যুক্ত নেই",
  "No doctor linked": "কোনো ডাক্তার যুক্ত নেই",
  Subscriptions: "সাবস্ক্রিপশন",
  Payments: "পেমেন্ট",
  "Agents only. Leave empty to create one.": "শুধু এজেন্ট। খালি রাখলে একটি তৈরি হবে।",
  "Sales manager": "সেলস ম্যানেজার",
  manager: "ম্যানেজার",
  Clinics: "ক্লিনিক",
  "Doctors on the journey": "যাত্রায় থাকা ডাক্তার",
  "Journey doctors": "যাত্রার ডাক্তার",
  "Signed prescriptions, 14 days": "সাইন করা প্রেসক্রিপশন, ১৪ দিন",
  "Signed prescriptions": "সাইন করা প্রেসক্রিপশন",
  "Paid payments": "পেইড পেমেন্ট",
  "Journey totals": "যাত্রার মোট",
  "Lead is a new name. Confirmed means the first payment arrived. Regular means 8 or more prescription days in the last 14.":
    "লিড মানে নতুন নাম। নিশ্চিত মানে প্রথম পেমেন্ট এসেছে। নিয়মিত মানে গত ১৪ দিনে ৮ বা তার বেশি প্রেসক্রিপশন দিন।",
  "Use in the last 14 days": "গত ১৪ দিনের ব্যবহার",
  "Registered clinics on the platform.": "প্ল্যাটফর্মে নিবন্ধিত ক্লিনিক।",
  "Leads and clinics the company is following.": "কোম্পানি যে লিড ও ক্লিনিক অনুসরণ করছে।",
  "Prescriptions signed in the last two weeks.": "গত দুই সপ্তাহে সাইন করা প্রেসক্রিপশন।",
  "Payments marked paid.": "পেইড চিহ্নিত পেমেন্ট।",
  "Regular, 8 or more days": "নিয়মিত, ৮ বা তার বেশি দিন",
  "Irregular, 1 to 7 days": "অনিয়মিত, ১ থেকে ৭ দিন",
  "No prescription days": "কোনো প্রেসক্রিপশন দিন নেই",
  "Support tickets": "সাপোর্ট টিকিট",
  Open: "খোলা",
  Done: "শেষ",
  "Calls due": "বাকি কল",
  "Doctors who need a call today.": "যে ডাক্তারদের আজ কল লাগবে।",
  "Support requests still waiting.": "যে সাপোর্ট অনুরোধ এখনো অপেক্ষায়।",
  "New leads": "নতুন লিড",
  "Names that still need a first call.": "যে নামগুলোর এখনো প্রথম কল বাকি।",
  "On trial": "ট্রায়ালে",
  "Clinics using the product before paying.": "পেমেন্টের আগে পণ্য ব্যবহার করা ক্লিনিক।",
  "Waiting for the first reply.": "প্রথম উত্তরের অপেক্ষা।",
  "Someone is already helping.": "কেউ ইতিমধ্যে সাহায্য করছেন।",
  "Closed after the clinic was helped.": "ক্লিনিককে সাহায্যের পর বন্ধ।",
  "Still open": "এখনো খোলা",
  "Open and in progress together.": "খোলা ও চলমান একসাথে।",
  "Clinic plans on file.": "নথিতে থাকা ক্লিনিক প্ল্যান।",
  Active: "সক্রিয়",
  "Clinics whose plan is on.": "যে ক্লিনিকের প্ল্যান চালু।",
  "Need payment": "পেমেন্ট লাগবে",
  "Waiting, past due, or not started.": "অপেক্ষা, মেয়াদোত্তীর্ণ, বা শুরু হয়নি।",
  "Gateway payments recorded.": "গেটওয়েতে লেখা পেমেন্ট।",
  "Can see every lead": "সব লিড দেখতে পারেন",
  Cancel: "বাতিল",
  "Your referral code": "আপনার রেফারেল কোড",
  "A clinic can type this when they register on the store.": "স্টোরে নিবন্ধনের সময় ক্লিনিক এটি লিখতে পারে।",
  "Use the menu on the left. Doctor journey is the list. Today's calls is the work for today.":
    "বাঁদিকের মেনু ব্যবহার করুন। ডাক্তারের যাত্রা তালিকা। আজকের কল আজকের কাজ।",
  "Filter by step": "ধাপ দিয়ে ফিল্টার",
  "How to use": "কীভাবে ব্যবহার করবেন",
  Collected: "আদায়",
  Waiting: "অপেক্ষা",
  "Record offline payment": "অফলাইন পেমেন্ট লিখুন",
  "Approve held payment": "আটকে থাকা পেমেন্ট অনুমোদন",
  "Clinic subscription": "ক্লিনিক সাবস্ক্রিপশন",
  "Gateway payment": "গেটওয়ে পেমেন্ট",
  "No transaction id": "ট্রানজেকশন আইডি নেই",
  "Activated automatically by SSLCommerz.": "SSLCommerz নিজে থেকে চালু করেছে।",
  "Payment confirmed. Clinic activation is applied automatically.":
    "পেমেন্ট নিশ্চিত। ক্লিনিক নিজে থেকে চালু হয়।",
  "Payment is held for risk review. Approve it in the gateway list to activate the clinic.":
    "ঝুঁকি পর্যালোচনার জন্য পেমেন্ট আটকে আছে। ক্লিনিক চালু করতে গেটওয়ে তালিকায় অনুমোদন করুন।",
  "Waiting for the clinic to finish SSLCommerz checkout. Activation happens automatically after payment.":
    "ক্লিনিক SSLCommerz চেকআউট শেষ করার অপেক্ষা। পেমেন্টের পর নিজে থেকে চালু হয়।",
  "Clinic plan is active.": "ক্লিনিক প্ল্যান সক্রিয়।",
  "No completed SSLCommerz payment yet. The clinic activates automatically after gateway payment.":
    "এখনো কোনো সম্পূর্ণ SSLCommerz পেমেন্ট নেই। গেটওয়ে পেমেন্টের পর ক্লিনিক নিজে থেকে চালু হয়।",
  "No end date": "শেষ তারিখ নেই",
  "About the update feed": "আপডেট ফিড সম্পর্কে",
  "Update feed": "আপডেট ফিড",
  "No feed yet": "এখনো কোনো ফিড নেই",
  Unknown: "অজানা",
  "Could not load desktop releases": "ডেস্কটপ রিলিজ লোড হয়নি",
  "Could not load Pharma bind": "স্পনসর ওষুধ লোড হয়নি",
  "Could not load sponsor medicines": "স্পনসর ওষুধ লোড হয়নি",
  "Password must be at least 6 characters.": "পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে।",
  "Passwords do not match.": "পাসওয়ার্ড মেলেনি।",
  "Could not save the password.": "পাসওয়ার্ড সেভ হয়নি।",
  "Could not save the chamber.": "চেম্বার সেভ হয়নি।",
  "Could not save the chambers.": "চেম্বারগুলো সেভ হয়নি।",
  "Doctors and assistants must be assigned to at least one chamber.":
    "ডাক্তার ও অ্যাসিস্ট্যান্টকে অন্তত একটি চেম্বারে দিতে হবে।",
  "Doctors and assistants must keep at least one chamber.":
    "ডাক্তার ও অ্যাসিস্ট্যান্টের অন্তত একটি চেম্বার থাকতে হবে।",
  "You cannot lock your own account": "নিজের অ্যাকাউন্ট লক করা যায় না",
  "Use your own password reset flow": "নিজের পাসওয়ার্ড বদলের পথ ব্যবহার করুন",
  "Block this person from signing in": "এই ব্যক্তিকে সাইন ইন থেকে আটকান",
  "Allow sign-in again": "আবার সাইন ইন করতে দিন",
  "Clinic copy kept": "ক্লিনিকের কপি রাখা হয়েছে",
  "Device copy applied": "ডিভাইসের কপি প্রয়োগ হয়েছে",
  "Already in sync": "ইতিমধ্যে মিলে আছে",
  "Could not apply": "প্রয়োগ হয়নি",
  "Acknowledge note (optional)": "দেখেছি নোট (ঐচ্ছিক)",
  "Close note (optional)": "বন্ধ নোট (ঐচ্ছিক)",
  "Seen note (optional)": "দেখেছি নোট (ঐচ্ছিক)",
  "No cases for this filter.": "এই ফিল্টারে কোনো কেস নেই।",
  Terms: "শব্দ",
  Groups: "গ্রুপ",
  "Dose rules": "ডোজ নিয়ম",
  "Doctor pin / boost": "ডাক্তার পিন / বুস্ট",
  Settings: "সেটিংস",
  Specialties: "স্পেশালিটি",
  "Advice sets": "পরামর্শ সেট",
  "By section": "অংশ অনুযায়ী",
  "No terms match. Upload preset lists above, or add one.": "কোনো শব্দ মেলেনি। উপরে তালিকা আপলোড করুন, বা একটি যোগ করুন।",
  "Add or update terms from a CSV file": "CSV ফাইল থেকে শব্দ যোগ বা আপডেট",
  Hide: "লুকান",
  Pin: "পিন",
  Boost: "বাড়ান",
  Lower: "কমান",
  "Search ranking": "সার্চ র‍্যাঙ্কিং",
  "Medicine systems": "ওষুধের ধরন",
  "No catalogue breakdown yet.": "এখনো ওষুধের ধরনভিত্তিক ভাগ নেই।",
  "Medicine system · ওষুধের ধরন": "ওষুধের ধরন",
  "Super admin sets search ranking on Medicine catalog. This dashboard only shows catalogue counts.":
    "সুপার অ্যাডমিন ওষুধের তালিকায় সার্চ র‍্যাঙ্কিং ঠিক করেন। এই ড্যাশবোর্ড শুধু তালিকার সংখ্যা দেখায়।",
  "Shared prescriptions that could not be sent after several tries.":
    "কয়েকবার চেষ্টার পরও পাঠানো যায়নি এমন শেয়ার করা প্রেসক্রিপশন।",
  "Today · আজ": "আজ",
  "Last 3 days · ৩ দিন": "গত ৩ দিন",
  "Last 7 days · ৭ দিন": "গত ৭ দিন",
  "Last 15 days · ১৫ দিন": "গত ১৫ দিন",
  "Last 1 month · ১ মাস": "গত ১ মাস",
  Today: "আজ",
  "Last 3 days": "গত ৩ দিন",
  "Last 7 days": "গত ৭ দিন",
  "Last 15 days": "গত ১৫ দিন",
  "Last 1 month": "গত ১ মাস",
  "Data changed on the server.": "সার্ভারে তথ্য বদলেছে।",
  "Refresh view": "পাতা রিফ্রেশ",
  "Not available in the admin panel": "অ্যাডমিন প্যানেলে নেই",
  "Invalid email or password": "ইমেইল বা পাসওয়ার্ড ভুল",
  Unauthorized: "অনুমতি নেই",
  Forbidden: "এই কাজের অনুমতি নেই",
  "Internal server error": "সার্ভারে সমস্যা হয়েছে। একটু পর আবার চেষ্টা করুন।",
  Previous: "আগের",
  Next: "পরের",
  "Create user": "ব্যবহারকারী তৈরি",
  "New account": "নতুন অ্যাকাউন্ট",
  "Password (optional)": "পাসওয়ার্ড (ঐচ্ছিক)",
  "Leave blank to use a login code": "লগইন কোড ব্যবহার করতে খালি রাখুন",
  "Doctors and assistants must have at least one chamber.": "ডাক্তার ও অ্যাসিস্ট্যান্টের অন্তত একটি চেম্বার লাগবে।",
  "Search chambers to add…": "যোগ করতে চেম্বার খুঁজুন…",
  "Type to search — selected chambers appear as chips. Scales to thousands of chambers.":
    "খুঁজতে লিখুন — বাছাই করা চেম্বার চিপ হিসেবে দেখায়। হাজার হাজার চেম্বারেও চলে।",
  "No chambers selected": "কোনো চেম্বার বাছাই হয়নি",
  "No more matches": "আর মিল নেই",
  "Chamber search failed": "চেম্বার খোঁজা যায়নি",
  "No matching doctors": "মিল পাওয়া ডাক্তার নেই",
  "Could not search doctors": "ডাক্তার খোঁজা যায়নি",
  "New password": "নতুন পাসওয়ার্ড",
  "Confirm password": "পাসওয়ার্ড নিশ্চিত করুন",
  "Save password": "পাসওয়ার্ড সেভ",
  "Save assignment": "দায়িত্ব সেভ",
  Doctors: "ডাক্তার",
  Address: "ঠিকানা",
  "Map location": "মানচিত্রের অবস্থান",
  Fee: "ফি",
  Pad: "প্যাড",
  "Print profile": "প্রিন্ট প্রোফাইল",
  "Add chamber": "চেম্বার যোগ",
  "Visit fee (BDT)": "ভিজিট ফি (টাকা)",
  "Prescription pad color": "প্রেসক্রিপশন প্যাডের রং",
  "Paper size": "কাগজের মাপ",
  "A5 (smaller)": "A5 (ছোট)",
  "A4 (full page)": "A4 (পুরো পাতা)",
  "Logo link (optional)": "লোগোর লিংক (ঐচ্ছিক)",
  "Map · north/south": "মানচিত্র · উত্তর/দক্ষিণ",
  "Map · east/west": "মানচিত্র · পূর্ব/পশ্চিম",
  "Nearby distance (meters)": "কাছের দূরত্ব (মিটার)",
  "Pad color": "প্যাডের রং",
  "Opening hours": "খোলার সময়",
  "Paste a web link to the logo": "লোগোর ওয়েব লিংক দিন",
  "How far from the pin still counts as this chamber": "পিন থেকে কত দূর পর্যন্ত এই চেম্বার ধরা হবে",
  "Name (BN)": "নাম (বাংলা)",
  "Price (BDT)": "দাম (টাকা)",
  "Interval (months)": "মেয়াদ (মাস)",
  Badge: "ব্যাজ",
  "Trial days": "ট্রায়ালের দিন",
  "Sort order": "সাজানোর ক্রম",
  Description: "বিবরণ",
  "Description (BN)": "বিবরণ (বাংলা)",
  "Store listing": "স্টোর তালিকা",
  "Features included": "যে সুবিধা আছে",
  "Edit plan": "প্ল্যান সম্পাদনা",
  "Save changes": "পরিবর্তন সেভ",
  "All plans": "সব প্ল্যান",
  Payment: "পেমেন্ট",
  Period: "মেয়াদ",
  "Gateway payments": "গেটওয়ে পেমেন্ট",
  Invoice: "ইনভয়েস",
  Transaction: "লেনদেন",
  Invite: "আমন্ত্রণ",
  "Cancel subscription": "সাবস্ক্রিপশন বাতিল",
  "Store download": "স্টোর ডাউনলোড",
  "Newest build": "নতুন বিল্ড",
  "Published builds": "প্রকাশিত বিল্ড",
  "Use for store": "স্টোরে ব্যবহার",
  "Mark as latest on the store": "স্টোরে সর্বশেষ হিসেবে চিহ্নিত করুন",
  "Publish release": "রিলিজ প্রকাশ",
  Listed: "তালিকাভুক্ত",
  "This file is no longer on the update feed.": "এই ফাইল আর আপডেট ফিডে নেই।",
  "Not recorded": "লেখা হয়নি",
  "Make latest": "সর্বশেষ করুন",
  Brand: "ব্র্যান্ড",
  Soft: "হালকা",
  Hover: "হোভার",
  "Restore default colors": "ডিফল্ট রং ফেরান",
  "Visible in search": "সার্চে দেখা যায়",
  "Hidden from search": "সার্চ থেকে লুকানো",
  "Update the catalog from DGDA": "DGDA থেকে তালিকা আপডেট",
  "Scan official DGDA register": "সরকারি DGDA রেজিস্টার স্ক্যান",
  "Sync local pack only": "শুধু স্থানীয় প্যাক সিঙ্ক",
  Generic: "জেনেরিক",
  Strength: "মাত্রা",
  Company: "কোম্পানি",
  Order: "ক্রম",
  "No medicines match this search.": "এই খোঁজে কোনো ওষুধ মেলেনি।",
  "No matches in the medicine catalog": "ওষুধের তালিকায় মিল নেই",
  "Could not load catalog list — check connection and try again":
    "তালিকা লোড হয়নি — সংযোগ দেখে আবার চেষ্টা করুন",
  Recipient: "প্রাপক",
  Code: "কোড",
  "Sent by": "পাঠিয়েছেন",
  Result: "ফলাফল",
  Title: "শিরোনাম",
  "Cover accent": "কভারের রং",
  Summary: "সারাংশ",
  Body: "মূল লেখা",
  "Hero image URL": "প্রধান ছবির লিংক",
  "Key points ( | separated)": "মূল পয়েন্ট ( | দিয়ে আলাদা)",
  "Read minutes": "পড়ার মিনিট",
  "Tags (comma)": "ট্যাগ (কমা)",
  "Optional PDF / source URL": "ঐচ্ছিক PDF / উৎস লিংক",
  Author: "লেখক",
  "Source label": "উৎসের নাম",
  "3D kit (anatomy)": "৩ডি কিট (অ্যানাটমি)",
  Sort: "সাজান",
  Drafts: "খসড়া",
  Updated: "আপডেট",
  "Publish a new article": "নতুন লেখা প্রকাশ",
  Person: "ব্যক্তি",
  Action: "কাজ",
  Commission: "কমিশন",
  "All sections": "সব বিভাগ",
  "Ask for left / right side": "বাম / ডান দিক জিজ্ঞাসা",
  "Save details": "বিবরণ সেভ",
  "All specialties": "সব বিশেষত্ব",
  "(no specialty, shared)": "(বিশেষত্ব নেই, সবার)",
  "Upload preset lists": "প্রিসেট তালিকা আপলোড",
  "Choose a JSON file, then pick the specialty and section.": "একটি JSON ফাইল বাছুন, তারপর বিশেষত্ব ও বিভাগ বাছুন।",
  File: "ফাইল",
  Specialty: "বিশেষত্ব",
  Section: "বিভাগ",
  "List name (sheet lists)": "তালিকার নাম (শিট তালিকা)",
  Folder: "ফোল্ডার",
  "Overwrite scores of names that already exist": "যে নাম আগে থেকে আছে তার স্কোর বদলান",
  "Preview (no changes)": "প্রিভিউ (কোনো পরিবর্তন নয়)",
  Import: "ইমপোর্ট",
  New: "নতুন",
  "Score changed": "স্কোর বদলেছে",
  "Already there": "আগে থেকে আছে",
  Total: "মোট",
  "Sub-type": "উপধরন",
  "Shown to doctors": "ডাক্তারদের দেখানো",
  Score: "স্কোর",
  "Recently changed": "সম্প্রতি বদলেছে",
  "+ Add a term": "+ শব্দ যোগ",
  "Set score": "স্কোর দিন",
  "Export CSV": "CSV রপ্তানি",
  "Import CSV": "CSV আমদানি",
  Details: "বিবরণ",
  "Choose section": "বিভাগ বাছুন",
  "Search medicine": "ওষুধ খুঁজুন",
  "Add line": "লাইন যোগ",
  "No lines yet.": "এখনো কোনো লাইন নেই।",
  "+ Create preset group": "+ প্রিসেট গ্রুপ তৈরি",
  "Create group": "গ্রুপ তৈরি",
  Items: "আইটেম",
  "Dose guide": "ডোজ গাইড",
  "+ Add dose rule": "+ ডোজ নিয়ম যোগ",
  "Overwrite existing": "আগেরগুলো বদলান",
  "Form / Strength": "ফর্ম / মাত্রা",
  Dose: "ডোজ",
  Duration: "সময়কাল",
  Meal: "খাবার",
  "Follow-up day presets": "ফলো-আপ দিনের প্রিসেট",
  "Vitals list": "ভাইটাল তালিকা",
  On: "চালু",
  Label: "লেবেল",
  Unit: "একক",
  Placeholder: "প্লেসহোল্ডার",
  "Save settings": "সেটিংস সেভ",
  "Profiles": "প্রোফাইল",
  "Prints with": "যে প্রোফাইলে ছাপে",
  "No doctors are assigned to this chamber yet.": "এই চেম্বারে এখনো কোনো ডাক্তার নেই।",
  "Shared chamber profile": "চেম্বারের শেয়ার করা প্রোফাইল",
  "Remove shared profile": "শেয়ার করা প্রোফাইল সরান",
  "(locked)": "(লক)",
  "Find a person, then lock the account, set a password, or assign chambers.":
    "ব্যক্তিকে খুঁজুন, তারপর অ্যাকাউন্ট লক করুন, পাসওয়ার্ড দিন, বা চেম্বার দিন।",
};

const PATTERNS = [
  [/^How to use (.+)$/, (m) => `কীভাবে ব্যবহার করবেন: ${translateAdminText(m[1])}`],
  [/^How to use: (.+)$/, (m) => `কীভাবে ব্যবহার করবেন: ${translateAdminText(m[1])}`],
  [/^(\d+) prescriptions?$/, (m) => `${m[1]}টি প্রেসক্রিপশন`],
  [/^(\d+) staff accounts?$/, (m) => `${m[1]}টি স্টাফ অ্যাকাউন্ট`],
  [/^(\d+) still open$/, (m) => `${m[1]}টি এখনো খোলা`],
  [/^(\d+) doctor or assistant (has|have) no chamber$/, (m) => `${m[1]} জন ডাক্তার বা অ্যাসিস্ট্যান্টের চেম্বার নেই`],
  [/^(\d+) mismatched records? need a look$/, (m) => `${m[1]}টি অমিল রেকর্ড দেখা দরকার`],
  [/^(\d+) patient messages? did not send$/, (m) => `${m[1]}টি রোগীর মেসেজ যায়নি`],
  [/^(\d+) calls? due today$/, (m) => `আজ ${m[1]}টি কল বাকি`],
  [/^(\d+) support tickets? still open$/, (m) => `${m[1]}টি সাপোর্ট টিকিট এখনো খোলা`],
  [/^(\d+) clinics? (has|have) not paid yet$/, (m) => `${m[1]}টি ক্লিনিক এখনো পেমেন্ট করেনি`],
  [/^(\d+) new leads? waiting$/, (m) => `${m[1]}টি নতুন লিড অপেক্ষা করছে`],
  [/^Set password — (.+)$/, (m) => `পাসওয়ার্ড দিন — ${m[1]}`],
  [/^Assign chambers — (.+)$/, (m) => `চেম্বার দিন — ${m[1]}`],
  [/^Edit — (.+)$/, (m) => `সম্পাদনা — ${m[1]}`],
  [/^Edit “(.+)”$/, (m) => `সম্পাদনা “${m[1]}”`],
  [/^Edit (.+)$/, (m) => `সম্পাদনা ${m[1]}`],
  [/^Offer v(.+) as the store download\?$/, (m) => `v${m[1]} কি স্টোর ডাউনলোড হিসেবে দেবেন?`],
  [/^Signed in, but dashboard failed to load: (.+)$/, (m) => `সাইন ইন হয়েছে, কিন্তু ড্যাশবোর্ড লোড হয়নি: ${translateAdminText(m[1])}`],
  [/^Calls due: (\d+)\. Open tickets: (\d+)\. Leads: (\d+)\. Trials: (\d+)\.$/, (m) =>
    `বাকি কল: ${m[1]}। খোলা টিকিট: ${m[2]}। লিড: ${m[3]}। ট্রায়াল: ${m[4]}।`],
  [/^Open tickets: (\d+)\. Calls due: (\d+)\.$/, (m) => `খোলা টিকিট: ${m[1]}। বাকি কল: ${m[2]}।`],
  [/^Your referral code: (.+)\. A clinic can type this when they register on the store\.$/, (m) =>
    `আপনার রেফারেল কোড: ${m[1]}। স্টোরে নিবন্ধনের সময় ক্লিনিক এটি লিখতে পারে।`],
  [/^Suggested: (.+)$/, (m) => `প্রস্তাবিত: ${translateAdminText(m[1])}`],
  [/^Page (\d+) \/ (\d+)$/, (m) => `পাতা ${m[1]} / ${m[2]}`],
  [/^(\d+)–(\d+) of (\d+)$/, (m) => `${m[3]}টির মধ্যে ${m[1]}–${m[2]}`],
  [/^One plan covers the whole clinic\. Payment gateway: practice mode\.$/, () =>
    "একটি প্ল্যান পুরো ক্লিনিক ঢাকে। পেমেন্ট গেটওয়ে: প্র্যাকটিস মোড।"],
  [/^One plan covers the whole clinic\. Payment gateway: live\.$/, () =>
    "একটি প্ল্যান পুরো ক্লিনিক ঢাকে। পেমেন্ট গেটওয়ে: লাইভ।"],
  [/^Could not load prescriptions$/, () => "প্রেসক্রিপশন লোড হয়নি"],
];

let painting = false;
let hooksOn = false;

export function translateAdminText(value) {
  const text = String(value ?? "");
  if (!text || getAdminLang() !== "bn") return text;
  if (BN[text]) return BN[text];
  for (const [re, make] of PATTERNS) {
    const m = text.match(re);
    if (m) return make(m);
  }
  return text;
}

export function plainAdminMessage(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "Something went wrong. Try again.";
  const lower = raw.toLowerCase();
  if (lower.includes(".env") || lower.includes("dry-run") || lower.includes("dry run")) {
    return "This setting is still in practice mode. Nothing is sent to real phones yet.";
  }
  if (raw.startsWith("{") || raw.startsWith("[")) return "The server could not complete that. Try again.";
  if (/^[A-Z0-9_]{3,}$/.test(raw)) return "The server could not complete that. Try again.";
  if (lower === "unauthorized" || lower === "forbidden") return "You do not have permission for that.";
  if (lower.includes("invalid email or password") || lower.includes("invalid credentials")) {
    return "Email or password is wrong.";
  }
  return raw;
}

function translateNodeText(node) {
  const raw = node.nodeValue;
  if (!raw) return;
  const trimmed = raw.trim();
  if (!trimmed) return;
  const next = translateAdminText(trimmed);
  if (next === trimmed) return;
  node.nodeValue = raw.replace(trimmed, next);
}

function walk(root) {
  if (!root) return;
  const skip = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentElement;
        if (!parent || skip.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest("code, pre, textarea, [data-no-i18n]")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
      if (skip.has(node.tagName) || node.hasAttribute?.("data-no-i18n")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const texts = [];
  const els = [];
  let cur = walker.currentNode;
  if (cur.nodeType === Node.ELEMENT_NODE) els.push(cur);
  while ((cur = walker.nextNode())) {
    if (cur.nodeType === Node.TEXT_NODE) texts.push(cur);
    else els.push(cur);
  }
  for (const el of els) {
    for (const attr of ["placeholder", "aria-label", "title", "aria-placeholder"]) {
      if (!el.hasAttribute?.(attr)) continue;
      const val = el.getAttribute(attr);
      const next = translateAdminText(val);
      if (next !== val) el.setAttribute(attr, next);
    }
  }
  for (const node of texts) translateNodeText(node);
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

export function applyAdminChrome() {
  const lang = getAdminLang();
  const titles = VIEW_TITLE[lang] || VIEW_TITLE.en;
  const groups = NAV_GROUP[lang] || NAV_GROUP.en;
  const htmlLang = lang === "bn" ? "bn" : "en";
  if (document.documentElement.lang !== htmlLang) document.documentElement.lang = htmlLang;
  const title = lang === "bn" ? "ক্লিনিক্যাল ওএস — অ্যাডমিন" : "Clinical OS — Admin";
  if (document.title !== title) document.title = title;
  document.querySelectorAll("aside .nav").forEach((btn) => {
    const label = titles[btn.dataset.view];
    if (label) setText(btn, label);
  });
  const groupEls = [...document.querySelectorAll("aside .nav-group")];
  const groupKeys = ["start", "company", "clinic", "medicines", "help"];
  groupEls.forEach((el, i) => {
    if (groups[groupKeys[i]]) setText(el, groups[groupKeys[i]]);
  });
  const logout = document.getElementById("logout");
  if (logout) setText(logout, lang === "bn" ? BN["Log out"] : "Log out");
  document.querySelectorAll(".lang-switch").forEach((el) => {
    const label = lang === "bn" ? BN.Language : "Language";
    if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
  });
}

let langObserver = null;
let paintQueued = false;

export function paintAdminLang(root = document.body) {
  if (painting) return;
  painting = true;
  langObserver?.disconnect();
  try {
    applyAdminChrome();
    if (getAdminLang() === "bn" && root) walk(root);
  } finally {
    painting = false;
    langObserver?.observe(document.documentElement, { childList: true, subtree: true });
  }
}

function queueAdminPaint() {
  if (paintQueued || painting || getAdminLang() !== "bn") return;
  paintQueued = true;
  requestAnimationFrame(() => {
    paintQueued = false;
    paintAdminLang(document.body);
  });
}

export function installAdminLangHooks() {
  if (hooksOn) return;
  hooksOn = true;
  const nativeConfirm = window.confirm.bind(window);
  const nativeAlert = window.alert.bind(window);
  window.confirm = (msg) => nativeConfirm(translateAdminText(plainAdminMessage(msg)));
  window.alert = (msg) => nativeAlert(translateAdminText(plainAdminMessage(msg)));
  langObserver = new MutationObserver(() => queueAdminPaint());
  langObserver.observe(document.documentElement, { childList: true, subtree: true });
  paintAdminLang(document.body);
}
