/** Persist doctor sign-in hints on this PC (never stores OTP). */

const KEY = "cos.doctor.loginRemember.v1";

export type LoginRemember = {
  phone: string;
  bmdc: string;
  remember: boolean;
  /** After a successful OTP login, password can unlock this PC for N days. */
  trustedUntil?: number;
};

export function loadLoginRemember(): LoginRemember | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LoginRemember;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      phone: String(parsed.phone || ""),
      bmdc: String(parsed.bmdc || ""),
      remember: parsed.remember === true,
      trustedUntil:
        typeof parsed.trustedUntil === "number" ? parsed.trustedUntil : undefined,
    };
  } catch {
    return null;
  }
}

export function saveLoginRemember(next: LoginRemember): void {
  try {
    if (!next.remember) {
      localStorage.removeItem(KEY);
      return;
    }
    localStorage.setItem(
      KEY,
      JSON.stringify({
        phone: next.phone.trim(),
        bmdc: next.bmdc.trim(),
        remember: true,
        trustedUntil: next.trustedUntil,
      })
    );
  } catch {
    /* ignore quota */
  }
}

export function isDeviceTrusted(rec: LoginRemember | null): boolean {
  if (!rec?.remember || !rec.trustedUntil) return false;
  return Date.now() < rec.trustedUntil;
}

/** 30 days after a successful OTP on a remembered device. */
export function trustDeviceForDays(days = 30): number {
  return Date.now() + days * 24 * 60 * 60 * 1000;
}
