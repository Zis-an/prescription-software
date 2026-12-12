/** Pure helper smoke for doctor UX additions. */
function normalizeBdWhatsAppPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("880") && digits.length >= 13) return digits;
  if (digits.startsWith("0") && digits.length >= 11) return `880${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("1")) return `880${digits}`;
  if (digits.length >= 11) return digits;
  return null;
}

function buildWhatsAppShareUrl(opts) {
  const text = [
    opts.patientName ? `Prescription for ${opts.patientName}` : "Your prescription",
    opts.verifyCode ? `Verify code: ${opts.verifyCode}` : null,
    opts.shareUrl,
  ]
    .filter(Boolean)
    .join("\n");
  const encoded = encodeURIComponent(text);
  const phone = normalizeBdWhatsAppPhone(opts.phone);
  if (phone) return `https://wa.me/${phone}?text=${encoded}`;
  return `https://wa.me/?text=${encoded}`;
}

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL", msg);
    failed++;
  }
}

assert(normalizeBdWhatsAppPhone("+8801711000001") === "8801711000001", "plus880");
assert(normalizeBdWhatsAppPhone("01711000001") === "8801711000001", "local0");
assert(normalizeBdWhatsAppPhone("1711000001") === "8801711000001", "10digit");
const wa = buildWhatsAppShareUrl({
  phone: "01711000001",
  shareUrl: "http://127.0.0.1:5175/?token=abc",
  verifyCode: "VTEST",
  patientName: "Karim",
});
assert(wa.includes("wa.me/8801711000001"), "wa phone");
assert(wa.includes("token%3Dabc") || wa.includes(encodeURIComponent("token=abc")), "wa text");

if (failed) {
  console.error(`SMOKE FAIL ${failed}`);
  process.exit(1);
}
console.log("SMOKE PASS — doctor WhatsApp helpers");
