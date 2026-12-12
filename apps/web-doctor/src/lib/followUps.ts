/** Follow-up due helpers for doctor workbench. */

export type FollowUpRow = {
  id: string;
  patientId: string;
  patientName: string;
  followUpDate: string;
  diagnosis?: string;
  daysUntil: number;
};

function parseIsoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

export function daysUntilFollowUp(isoDate: string | null | undefined): number | null {
  const day = parseIsoDate(isoDate);
  if (!day) return null;
  const target = new Date(`${day}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** Keep rows with ISO follow-up in [today - overdueDays, today + upcomingDays]. */
export function filterFollowUpsDue<
  T extends {
    id: string;
    patientId: string;
    followUpDate?: string | null;
    diagnosis?: string | null;
    patient?: { id?: string; name?: string } | null;
  },
>(
  rows: T[],
  opts: { overdueDays?: number; upcomingDays?: number } = {}
): FollowUpRow[] {
  const overdueDays = opts.overdueDays ?? 14;
  const upcomingDays = opts.upcomingDays ?? 7;
  const out: FollowUpRow[] = [];
  const seenPatient = new Set<string>();

  for (const rx of rows) {
    const day = parseIsoDate(rx.followUpDate || "");
    if (!day) continue;
    const days = daysUntilFollowUp(day);
    if (days == null) continue;
    if (days < -overdueDays || days > upcomingDays) continue;
    const patientId = rx.patientId || rx.patient?.id || "";
    if (!patientId || seenPatient.has(patientId)) continue;
    seenPatient.add(patientId);
    out.push({
      id: rx.id,
      patientId,
      patientName: rx.patient?.name || "Patient",
      followUpDate: day,
      diagnosis: rx.diagnosis || undefined,
      daysUntil: days,
    });
  }

  return out.sort((a, b) => a.daysUntil - b.daysUntil || a.followUpDate.localeCompare(b.followUpDate));
}

export function followUpLabel(daysUntil: number): string {
  if (daysUntil < 0) return `${Math.abs(daysUntil)}d overdue`;
  if (daysUntil === 0) return "Due today";
  if (daysUntil === 1) return "Tomorrow";
  return `In ${daysUntil}d`;
}
