/** Build a wa.me deep link for patient Rx share (no gateway required). */

export function normalizeBdWhatsAppPhone(raw: string | null | undefined): string | null {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("880") && digits.length >= 13) return digits;
  if (digits.startsWith("0") && digits.length >= 11) return `880${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("1")) return `880${digits}`;
  if (digits.length >= 11) return digits;
  return null;
}

export function buildWhatsAppShareUrl(opts: {
  phone?: string | null;
  shareUrl: string;
  verifyCode?: string | null;
  patientName?: string | null;
}): string | null {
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
  // No patient phone — open WhatsApp with text only (doctor picks contact).
  return `https://wa.me/?text=${encoded}`;
}
