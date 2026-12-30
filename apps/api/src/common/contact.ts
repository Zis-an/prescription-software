/** One spelling for a mobile number: 01711…, 1711… and 8801711… all become +8801711…. */
export function normalizePhone(phone: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("880") && digits.length >= 13) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `+880${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("1")) return `+880${digits}`;
  return `+${digits}`;
}

/** Every way the same number may be stored, for accounts saved before numbers were normalized. */
export function phoneForms(phone: string): string[] {
  const raw = String(phone || "").trim();
  if (!raw) return [];
  const normalized = normalizePhone(raw);
  const forms = new Set<string>([raw]);
  if (normalized) forms.add(normalized);
  if (/^\+880\d{10}$/.test(normalized)) {
    const local = normalized.slice(4);
    forms.add(`0${local}`);
    forms.add(normalized.slice(1));
    forms.add(local);
  }
  return [...forms];
}

/** Search text for a stored +880 number when someone types the local 01… form. */
export function phoneSearch(q: string): string {
  return /^01[\d\s-]*$/.test(q) ? q.replace(/\D/g, "").slice(1) : q;
}

/**
 * Same email whatever the letter case. Prisma turns this into ILIKE on
 * PostgreSQL, so `_` and `%` must be escaped or they match any character.
 */
export function sameEmail(email: string) {
  return { equals: email.trim().replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}
