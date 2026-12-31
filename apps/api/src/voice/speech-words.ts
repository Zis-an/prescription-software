/**
 * Bangla spellings the clinic voice should say. The TTS Latin reader guesses
 * medicine brands and a few clinic words poorly (Napa → নপা, Seclo → সেক্লো).
 * Person names stay with banglaName; other English is left for the TTS reader.
 */
const ROWS = `
napa=নাপা seclo,seklo=সেকলো sergel=সার্জেল fexo,fexofenadine=ফেক্সো monas=মোনাস
amodis=অ্যামোডিস azithrocin=অ্যাজিথ্রোসিন montair=মন্টেয়ার maxpro=ম্যাক্সপ্রো
ace=এইস alatrol=অ্যালাট্রল esoral=এসোরাল pantonix=প্যান্টোনিক্স finix=ফিনিক্স
losectil=লোসেক্টিল omeprazole=ওমিপ্রাজল paracetamol=প্যারাসিটামল metformin=মেটফরমিন
amlodipine=অ্যামলোডিপিন losartan=লোসারটান atorvastatin=অ্যাটোরভাস্ট্যাটিন insulin=ইনসুলিন
tablet,tab=ট্যাবলেট capsule,cap=ক্যাপসুল syrup=সিরাপ injection=ইনজেকশন
main=মেইন pad=প্যাড a4=এ ফোর a5=এ ফাইভ
chamber=চেম্বার clinic=ক্লিনিক green=গ্রিন life=লাইফ
hemoglobin,haemoglobin=হিমোগ্লোবিন creatinine=ক্রিয়েটিনিন glucose=গ্লুকোজ
cholesterol=কোলেস্টেরল bilirubin=বিলিরুবিন albumin=অ্যালবুমিন
`;

export const SPEECH_WORDS = new Map<string, string>();
for (const row of ROWS.trim().split("\n")) {
  for (const part of row.trim().split(/\s+/)) {
    const [keys, bn] = part.split("=");
    if (!bn) continue;
    for (const k of keys.split(",")) SPEECH_WORDS.set(k, bn);
  }
}
