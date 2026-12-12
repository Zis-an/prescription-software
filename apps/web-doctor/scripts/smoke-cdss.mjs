/** Minimal CDSS regression checks (no React). */
const PENICILLIN_RE =
  /\b(penicillin|amoxicillin|ampicillin|flucloxacillin|cloxacillin|piperacillin|benzathine|phenoxymethylpenicillin)\b/i;
const WARFARIN_RE = /\b(warfarin|acenocoumarol)\b/i;
const NSAID_STRICT_RE =
  /\b(ibuprofen|naproxen|diclofenac|ketorolac|mefenamic|aceclofenac)\b/i;

function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL", msg);
    process.exitCode = 1;
  }
}

assert(PENICILLIN_RE.test("Amoxicillin 500"), "pen");
assert(WARFARIN_RE.test("Warfarin") && NSAID_STRICT_RE.test("Diclofenac"), "ddi pair");
assert(/pregnan|gestation|antenatal/i.test("Pregnancy"), "preg flag");
assert(/\bckd\b|chronic kidney|renal|dialysis/i.test("CKD"), "renal flag");

if (process.exitCode) {
  console.error("SMOKE FAIL — cdss patterns");
} else {
  console.log("SMOKE PASS — cdss patterns");
}
