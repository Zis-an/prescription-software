/** Pure checks for the assistant desk: visit fees and who may sign in. */

/** Largest fee the appointment API accepts. */
export const MAX_FEE_BDT = 1_000_000;

/** Whole taka typed by hand, or null. An empty field is never read as 0. */
export function parseFee(raw) {
  const text = String(raw ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n <= MAX_FEE_BDT ? n : null;
}

/** The fee the till starts with. The API reports a visit without any fee as 0, so that starts empty. */
export function tillFee(row) {
  if (!row || row.feeBdt == null) return "";
  if (!row.paid && Number(row.feeBdt) === 0) return "";
  return String(row.feeBdt);
}

/** Roles the fee and attachment APIs accept. */
const DESK_ROLES = ["ASSISTANT", "DOCTOR"];
const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN"];

/** The i18n key explaining why this role may not use the desk, or "" when it may. */
export function deskRefusal(role) {
  if (DESK_ROLES.includes(role)) return "";
  return ADMIN_ROLES.includes(role) ? "adminRefused" : "roleRefused";
}

/** The role written in an access token. Only a hint for refusing early: /auth/me decides. */
export function tokenRole(token) {
  try {
    const part = String(token || "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const role = JSON.parse(atob(part)).role;
    return typeof role === "string" ? role : "";
  } catch {
    return "";
  }
}
