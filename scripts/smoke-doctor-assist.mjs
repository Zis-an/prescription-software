/**
 * Smoke checks for doctor-assist helpers (no browser).
 * Run: node scripts/smoke-doctor-assist.mjs
 * Or: npx tsx scripts/smoke-doctor-assist.ts (if present)
 */
import assert from "node:assert/strict";

function daysUntilFollowUp(isoDate) {
  const m = String(isoDate || "").match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) return null;
  const target = new Date(`${m[1]}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function filterFollowUpsDue(rows, opts = {}) {
  const overdueDays = opts.overdueDays ?? 14;
  const upcomingDays = opts.upcomingDays ?? 7;
  const out = [];
  const seen = new Set();
  for (const rx of rows) {
    const m = String(rx.followUpDate || "").match(/^(\d{4}-\d{2}-\d{2})/);
    if (!m) continue;
    const days = daysUntilFollowUp(m[1]);
    if (days == null || days < -overdueDays || days > upcomingDays) continue;
    if (!rx.patientId || seen.has(rx.patientId)) continue;
    seen.add(rx.patientId);
    out.push({ patientId: rx.patientId, daysUntil: days });
  }
  return out;
}

function computePedDose({ weightKg, mgPerKg, liquidMgPer5ml }) {
  const w = Number(weightKg);
  const m = Number(mgPerKg);
  if (!Number.isFinite(w) || w <= 0 || w > 120) return null;
  if (!Number.isFinite(m) || m <= 0 || m > 100) return null;
  const totalMg = Math.round(w * m * 10) / 10;
  const liquid = liquidMgPer5ml != null ? Number(liquidMgPer5ml) : null;
  let doseText = `${totalMg} mg`;
  if (liquid && liquid > 0) {
    const ml = Math.round((totalMg / liquid) * 5 * 10) / 10;
    doseText = `${ml} mL (${totalMg} mg)`;
  }
  return { totalMg, doseText };
}

function mergeDictationChunk(previous, chunk) {
  const prev = previous.trim();
  const next = chunk.trim();
  if (!next) return prev;
  if (!prev) return next;
  if (prev.endsWith(next)) return prev;
  if (next.startsWith(prev) && next.length > prev.length) return next;
  const prevWords = prev.split(/\s+/);
  const nextWords = next.split(/\s+/);
  for (let k = Math.min(prevWords.length, nextWords.length); k > 0; k--) {
    if (
      prevWords.slice(-k).join(" ").toLowerCase() ===
      nextWords.slice(0, k).join(" ").toLowerCase()
    ) {
      return [...prevWords, ...nextWords.slice(k)].join(" ");
    }
  }
  return `${prev} ${next}`;
}

const today = new Date();
today.setHours(0, 0, 0, 0);
const iso = (offset) => {
  const d = new Date(today);
  d.setDate(d.getDate() + offset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

assert.equal(daysUntilFollowUp(iso(0)), 0);
assert.equal(daysUntilFollowUp(iso(3)), 3);
assert.ok(daysUntilFollowUp(iso(-2)) < 0);
assert.equal(daysUntilFollowUp("in 14 days"), null);

const due = filterFollowUpsDue([
  { id: "1", patientId: "p1", followUpDate: iso(0) },
  { id: "2", patientId: "p1", followUpDate: iso(1) }, // dup patient dropped
  { id: "3", patientId: "p2", followUpDate: iso(20) }, // too far
  { id: "4", patientId: "p3", followUpDate: "soon" },
]);
assert.equal(due.length, 1);
assert.equal(due[0].patientId, "p1");

const ped = computePedDose({ weightKg: 10, mgPerKg: 15, liquidMgPer5ml: 120 });
assert.ok(ped);
assert.equal(ped.totalMg, 150);
assert.match(ped.doseText, /6\.3 mL/);

assert.equal(mergeDictationChunk("fever cough", "cough headache"), "fever cough headache");
assert.equal(mergeDictationChunk("pain", "pain"), "pain");

console.log("smoke-doctor-assist: OK");
