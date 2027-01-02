import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

/**
 * Patient finder: rules a doctor combines to find their own patients.
 * The doctor app's patients/finder.ts writes these; keep the two in step.
 * What was written is looked for in this doctor's own prescriptions only.
 */

/** Written on a prescription: looked for as text, optionally only lately (`within`). */
const RX_FIELDS = ["dx", "cc", "rx", "inv"] as const;
/** On the patient record, looked for as text. */
const PATIENT_FIELDS = ["allergy", "condition", "address", "ref"] as const;
const PICK_FIELDS = ["sex", "blood", "chamber"] as const;
const FIELDS = [...RX_FIELDS, ...PATIENT_FIELDS, ...PICK_FIELDS, "result", "age", "seen", "missed", "dues", "vaccine"] as const;

type Field = (typeof FIELDS)[number];
export type SuggestField = (typeof RX_FIELDS)[number] | (typeof PATIENT_FIELDS)[number] | "result" | "vaccine";
export const SUGGEST_FIELDS: SuggestField[] = [...RX_FIELDS, ...PATIENT_FIELDS, "result", "vaccine"];

export type FinderRule = {
  field: Field;
  not?: true;
  /** Several, separated by commas, mean any of them. */
  text?: string;
  min?: number;
  max?: number;
  /** Only the last so many days, today included. */
  within?: number;
};
export type Finder = { any?: true; rules: FinderRule[] };

export const MAX_RULES = 10;
const MAX_TEXT = 200;
const MAX_DAYS = 3650;

const bad = (why: string) => new BadRequestException(`Patient finder: ${why}`);

const limit = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function rule(raw: unknown): FinderRule {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const field = FIELDS.find((f) => f === o.field);
  if (!field) throw bad("unknown rule");
  const out: FinderRule = { field };
  if (o.not === true) out.not = true;
  const text = typeof o.text === "string" ? o.text.trim().slice(0, MAX_TEXT) : "";
  if (text) out.text = text;
  if (limit(o.min) !== undefined) out.min = limit(o.min);
  if (limit(o.max) !== undefined) out.max = limit(o.max);
  const within = limit(o.within);
  if (within !== undefined) {
    if (!Number.isInteger(within) || within < 1 || within > MAX_DAYS) throw bad(`days must be 1 to ${MAX_DAYS}`);
    out.within = within;
  }
  const ranged = out.min !== undefined || out.max !== undefined;
  if (field === "age" && !ranged) throw bad("age needs a number");
  if (field === "seen" && !out.within) throw bad("last visit needs a number of days");
  if (!["age", "seen", "missed", "dues"].includes(field) && !words(out.text).some((w) => plain(w.replace(/\*+$/, "")))) throw bad("a rule is empty");
  if (out.min !== undefined && out.max !== undefined && out.min > out.max) throw bad("the first number must be the smaller one");
  return out;
}

/** A checked filter from what a client sent (JSON text or a value); null when there is none. */
export function parseFinder(raw: unknown): Finder | null {
  if (raw === undefined || raw === null || raw === "") return null;
  let v = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      throw bad("not readable");
    }
  }
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (!Array.isArray(o.rules)) throw bad("no rules");
  if (o.rules.length > MAX_RULES) throw bad(`at most ${MAX_RULES} rules`);
  if (!o.rules.length) return null;
  return { ...(o.any === true ? { any: true as const } : {}), rules: o.rules.map(rule) };
}

/** "Napa, Ace" → ["Napa", "Ace"] */
export const words = (text?: string) => (text ?? "").split(/[,،]/).map((w) => w.trim()).filter(Boolean);

/** % and _ are typed as themselves, not as wildcards. */
const like = (word: string) => `%${word.replace(/[\\%_]/g, "\\$&")}%`;
const anyOf = (text: string | undefined, one: (pattern: string) => Prisma.Sql) => Prisma.sql`(${Prisma.join(words(text).map((w) => one(like(w))), " OR ")})`;

/**
 * Clinical names match by whole words: "Ace" is not in "Paracetamol", nor "MI" in
 * "Migraine". A star at the end asks for the beginning only: "diabet*".
 */
const PUNCTUATION = "/()+,.;:-";
const plain = (word: string) => word.replace(/[/()+,.;:\s[\]-]+/g, " ").trim();
const wordLike = (word: string) => {
  const begins = word.endsWith("*");
  const pattern = plain(word.replace(/\*+$/, "")).replace(/[\\%_]/g, "\\$&");
  return begins ? `% ${pattern}%` : `% ${pattern} %`;
};
const hasWord = (cols: Prisma.Sql[], text?: string) => {
  const names = cols.map((c) => Prisma.sql`(' ' || regexp_replace(translate(${c}, ${`${PUNCTUATION}[]`}, ${" ".repeat(PUNCTUATION.length + 2)}), '[[:space:]]+', ' ', 'g') || ' ')`);
  return Prisma.sql`(${Prisma.join(words(text).filter((w) => plain(w.replace(/\*+$/, ""))).flatMap((w) => names.map((n) => Prisma.sql`${n} ILIKE ${wordLike(w)}`)), " OR ")})`;
};
const LABEL = Prisma.sql`i->>'label'`;

/** Midnight in the clinic (UTC+6), `days` days back with today as the first, as the UTC the columns hold. */
function since(today: string, days: number): string {
  const start = new Date(`${today}T00:00:00+06:00`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return start.toISOString().slice(0, 19);
}

const between = (value: Prisma.Sql, r: FinderRule) =>
  Prisma.sql`(${Prisma.join(
    [
      ...(r.min !== undefined ? [Prisma.sql`${value} >= ${r.min}::float8`] : []),
      ...(r.max !== undefined ? [Prisma.sql`${value} <= ${r.max}::float8`] : []),
    ],
    " AND ",
  )})`;

/** A result as a number; null for "Positive", "<0.5" and other text. */
const numeric = (text: Prisma.Sql) => Prisma.sql`(CASE WHEN trim(${text}) ~ '^[0-9]{1,12}([.][0-9]{1,6})?$' THEN trim(${text})::float8 END)`;

/** `p` is the patients table. An edited prescription's older version is not looked at. */
function ruleSql(r: FinderRule, doctorId: string, today: string): Prisma.Sql {
  const recent = (col: Prisma.Sql) => (r.within ? Prisma.sql`AND ${col} >= ${since(today, r.within)}::timestamp` : Prisma.empty);
  /** The same days for a DATE column, which has no time of day. */
  const recentDay = (col: Prisma.Sql) => (r.within ? Prisma.sql`AND ${col} > ${today}::date - ${r.within}::int` : Prisma.empty);
  const written = (match: Prisma.Sql) => Prisma.sql`EXISTS (
    SELECT 1 FROM prescriptions r WHERE r.patient_id = p.id AND r.doctor_id = ${doctorId} AND r.status = 'SIGNED'
      ${recent(Prisma.sql`r.signed_at`)} AND ${match})`;
  const listed = (col: Prisma.Sql, match = (x: Prisma.Sql) => hasWord([x], r.text)) => Prisma.sql`EXISTS (SELECT 1 FROM unnest(${col}) x WHERE ${match(Prisma.sql`x`)})`;

  switch (r.field) {
    case "dx":
      return written(Prisma.sql`(${hasWord([Prisma.sql`r.diagnosis`], r.text)} OR EXISTS (
        SELECT 1 FROM jsonb_path_query(r.content, '$.dx[*]') i WHERE ${hasWord([LABEL, Prisma.sql`i->>'code'`], r.text)}))`);
    case "cc":
      return written(Prisma.sql`(${hasWord([Prisma.sql`r.chief_complaint`], r.text)} OR EXISTS (
        SELECT 1 FROM jsonb_path_query(r.content, '$.cc[*]') i WHERE ${hasWord([LABEL], r.text)}))`);
    case "rx":
      return written(Prisma.sql`EXISTS (SELECT 1 FROM medication_lines m WHERE m.prescription_id = r.id
        AND ${hasWord([Prisma.sql`m.brand`, Prisma.sql`m.generic`], r.text)})`);
    case "inv":
      return written(Prisma.sql`EXISTS (SELECT 1 FROM jsonb_path_query(r.content, '$.inv[*]') i
        WHERE i->>'mode' = 'advised' AND ${hasWord([LABEL], r.text)})`);
    case "result": {
      const ranged = r.min !== undefined || r.max !== undefined;
      const value = (text: Prisma.Sql) => (ranged ? Prisma.sql`AND ${between(numeric(text), r)}` : Prisma.empty);
      return Prisma.sql`(${written(Prisma.sql`EXISTS (SELECT 1 FROM jsonb_path_query(r.content, '$.inv[*]') i
          WHERE i->>'mode' = 'report' AND ${hasWord([LABEL], r.text)} ${value(Prisma.sql`i->>'value'`)})`)}
        OR EXISTS (SELECT 1 FROM lab_observations l WHERE l.patient_id = p.id
          ${recent(Prisma.sql`l.observed_at`)} AND ${hasWord([Prisma.sql`l.name`], r.text)} ${value(Prisma.sql`l.value`)}))`;
    }
    case "allergy":
      return listed(Prisma.sql`p.allergies`);
    case "condition":
      return listed(Prisma.sql`p.conditions`);
    case "ref":
      return listed(Prisma.sql`p.referred_by`, (x) => anyOf(r.text, (w) => Prisma.sql`${x} ILIKE ${w}`));
    case "address":
      return anyOf(r.text, (w) => Prisma.sql`p.address ILIKE ${w}`);
    case "sex":
      return Prisma.sql`lower(left(p.sex, 1)) = ${r.text!.slice(0, 1).toLowerCase()}`;
    case "blood":
      return Prisma.sql`upper(replace(p.blood_group, ' ', '')) = ${r.text!.replace(/ /g, "").toUpperCase()}`;
    case "chamber":
      return Prisma.sql`p.chamber_id = ${r.text}`;
    case "age":
      // Whole years, so "to 5" takes in a child of 5 years and 11 months.
      return between(Prisma.sql`COALESCE(date_part('year', age(${today}::date, p.birth_date)), p.age_years)`, r);
    case "seen":
      return Prisma.sql`(EXISTS (
          SELECT 1 FROM prescriptions r WHERE r.patient_id = p.id AND r.doctor_id = ${doctorId}
            AND r.status IN ('SIGNED', 'SUPERSEDED') ${recent(Prisma.sql`r.signed_at`)})
        OR EXISTS (
          SELECT 1 FROM queue_items q JOIN user_chambers uc ON uc.chamber_id = q.chamber_id
          WHERE q.patient_id = p.id AND uc.user_id = ${doctorId}
            AND ((q.appointment_id IS NULL ${recent(Prisma.sql`q.created_at`)})
              /* A booked serial was made when it was booked: the day of the visit counts. */
              OR (q.appointment_id IS NOT NULL AND q.status IN ('current', 'done') ${recentDay(Prisma.sql`q.visit_date`)}))))`;
    case "vaccine":
      return Prisma.sql`EXISTS (SELECT 1 FROM patient_vaccines v WHERE v.patient_id = p.id
        AND ${hasWord([Prisma.sql`v.name`, Prisma.sql`v.brand`], r.text)} ${recentDay(Prisma.sql`v.given_on`)})`;
    case "dues": {
      // The same sum as summary() in treatments/treatments-math.ts.
      const balance = Prisma.sql`(
        COALESCE((SELECT sum(t.price_bdt - t.discount_bdt) FROM patient_treatments t
          WHERE t.patient_id = p.id AND t.doctor_id = ${doctorId} AND t.status <> 'cancelled'), 0)
        - COALESCE((SELECT sum(CASE WHEN y.kind = 'refund' THEN -y.amount_bdt ELSE y.amount_bdt END) FROM treatment_payments y
          WHERE y.patient_id = p.id AND y.doctor_id = ${doctorId} AND y.status = 'ISSUED'), 0))`;
      const ranged = r.min !== undefined || r.max !== undefined;
      return ranged ? Prisma.sql`(${balance} > 0 AND ${between(balance, r)})` : Prisma.sql`${balance} > 0`;
    }
    case "missed":
      // The same rule as shownStatus (appointments/status.ts): the day passed without the patient.
      return Prisma.sql`EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.id AND a.doctor_id = ${doctorId}
        AND a.date < ${today}::date AND a.status IN ('confirmed', 'no_show')
        ${r.within ? Prisma.sql`AND a.date >= ${today}::date - ${r.within}::int` : Prisma.empty})`;
  }
}

/** The filter as SQL on `p`. A "not" rule also keeps patients of whom it is not known. */
export function finderWhere(f: Finder, doctorId: string, today: string): Prisma.Sql {
  const parts = f.rules.map((r) => (r.not ? Prisma.sql`((${ruleSql(r, doctorId, today)}) IS NOT TRUE)` : Prisma.sql`((${ruleSql(r, doctorId, today)}) IS TRUE)`));
  return Prisma.sql`(${Prisma.join(parts, f.any ? " OR " : " AND ")})`;
}

/** What this doctor has written in a field, most patients first, for suggestions. `minePatient` limits the patients. */
export function suggestSql(field: SuggestField, q: string, doctorId: string, mine: Prisma.Sql): Prisma.Sql {
  const label = (key: "dx" | "cc" | "inv", mode?: "advised" | "report") => Prisma.sql`
    SELECT i->>'label' AS name, r.patient_id AS pid FROM prescriptions r
    CROSS JOIN LATERAL jsonb_path_query(r.content, ${`$.${key}[*]`}::jsonpath) i
    WHERE r.doctor_id = ${doctorId} AND r.status = 'SIGNED' ${mode ? Prisma.sql`AND i->>'mode' = ${mode}` : Prisma.empty}`;
  /** Older prescriptions have only the text, one a line. */
  const lines = (col: Prisma.Sql, key: "dx" | "cc") => Prisma.sql`
    UNION ALL SELECT x, r.patient_id FROM prescriptions r CROSS JOIN LATERAL unnest(string_to_array(${col}, chr(10))) x
    WHERE r.doctor_id = ${doctorId} AND r.status = 'SIGNED' AND jsonb_path_exists(r.content, ${`$.${key}[*]`}::jsonpath) IS NOT TRUE`;
  const listed = (col: Prisma.Sql) => Prisma.sql`SELECT x AS name, p.id AS pid FROM patients p CROSS JOIN LATERAL unnest(${col}) x WHERE ${mine}`;
  const from: Record<SuggestField, () => Prisma.Sql> = {
    dx: () => Prisma.sql`${label("dx")} ${lines(Prisma.sql`r.diagnosis`, "dx")}`,
    cc: () => Prisma.sql`${label("cc")} ${lines(Prisma.sql`r.chief_complaint`, "cc")}`,
    inv: () => label("inv", "advised"),
    result: () => Prisma.sql`${label("inv", "report")}
      UNION ALL SELECT l.name, p.id FROM lab_observations l JOIN patients p ON p.id = l.patient_id WHERE ${mine}`,
    rx: () => Prisma.sql`
      SELECT n.name, r.patient_id AS pid FROM prescriptions r JOIN medication_lines m ON m.prescription_id = r.id
      CROSS JOIN LATERAL (VALUES (m.brand), (m.generic)) n(name) WHERE r.doctor_id = ${doctorId} AND r.status = 'SIGNED'`,
    allergy: () => listed(Prisma.sql`p.allergies`),
    condition: () => listed(Prisma.sql`p.conditions`),
    ref: () => listed(Prisma.sql`p.referred_by`),
    vaccine: () => Prisma.sql`SELECT v.name, p.id AS pid FROM patient_vaccines v JOIN patients p ON p.id = v.patient_id WHERE ${mine}`,
    address: () => Prisma.sql`SELECT p.address AS name, p.id AS pid FROM patients p WHERE ${mine}`,
  };
  return Prisma.sql`SELECT min(s.name) AS name FROM (${from[field]()}) s
    WHERE trim(s.name) <> '' AND position(',' in s.name) = 0 AND s.name ILIKE ${like(q)}
    GROUP BY lower(trim(s.name)) ORDER BY count(DISTINCT s.pid) DESC, 1 LIMIT 12`;
}
