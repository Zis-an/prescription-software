/** What a receipt design may hold. The fields are those of apps/shared/receipt.mjs. Pure, see design.spec.ts. */

export const HIDEABLE = ["chamberName", "address", "chamberPhone", "serial", "age", "phone", "doctor", "bmdc", "cash", "collectedBy", "time"] as const;
export type ReceiptDesign = { logo?: string; logoSize?: "s" | "m" | "l"; title?: string; header?: string; footer?: string; hide?: string[] };

/** The doctor app shrinks the logo before sending; this is far above what it makes. */
const MAX_LOGO = 400_000;
const LOGO = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

export class DesignError extends Error {}

/** Only what is known, trimmed; what is empty is left out, so the standard receipt stays the default. */
export function cleanDesign(raw: unknown): ReceiptDesign {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new DesignError("The receipt design is missing");
  const r = raw as Record<string, unknown>;
  const out: ReceiptDesign = {};
  if (r.logo) {
    if (typeof r.logo !== "string" || !LOGO.test(r.logo)) throw new DesignError("The logo must be a PNG or JPEG picture");
    if (r.logo.length > MAX_LOGO) throw new DesignError("The logo is too large");
    out.logo = r.logo;
    out.logoSize = r.logoSize === "s" || r.logoSize === "l" ? r.logoSize : "m";
  }
  const text = (v: unknown, max: number, lines: number) =>
    typeof v === "string"
      ? v.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, lines).join("\n").slice(0, max).trim()
      : "";
  const title = text(r.title, 60, 1);
  const header = text(r.header, 300, 6);
  const footer = text(r.footer, 300, 6);
  if (title) out.title = title;
  if (header) out.header = header;
  if (footer) out.footer = footer;
  const hide = Array.isArray(r.hide) ? HIDEABLE.filter((k) => (r.hide as unknown[]).includes(k)) : [];
  if (hide.length) out.hide = hide;
  return out;
}
