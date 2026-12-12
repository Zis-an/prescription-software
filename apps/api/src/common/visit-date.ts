/**
 * Calendar "today" for queue visitDate (@db.Date).
 * Uses local Y-M-D as a UTC noon Date so Postgres DATE matches the clinic calendar
 * (avoids local-midnight → previous UTC day off-by-one).
 */
export function todayVisitDate(now = new Date()): Date {
  return new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0)
  );
}

/** Include legacy local-midnight encoding so older rows still list today. */
export function todayVisitDateCandidates(now = new Date()): Date[] {
  const preferred = todayVisitDate(now);
  const legacy = new Date(now);
  legacy.setHours(0, 0, 0, 0);
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const out = [preferred];
  if (key(legacy) !== key(preferred)) out.push(legacy);
  return out;
}
