/**
 * Patient age, for every app. A typed age is kept as an estimated birth date
 * with how exact it is, so a baby's "5m" is 5 months today and 6 next month.
 *
 * precision: "exact" (a real date of birth), "day" ("12d"), "month" ("5m",
 * "2y 3m") or "year" ("35").
 */

const MAX_YEARS = 130;
const DAY = 86_400_000;
const toLatin = (s) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (day) => new Date(`${String(day).slice(0, 10)}T00:00:00Z`);

/** Today in Bangladesh (UTC+6, no summer time), whatever the computer's zone. */
export const todayBd = (now = Date.now()) => iso(new Date(now + 6 * 3_600_000));

/** "2024-02-31" is not a date. */
const realDay = (y, m, d) => {
  const day = `${y}-${pad(m)}-${pad(d)}`;
  const t = utc(day);
  return !Number.isNaN(t.getTime()) && iso(t) === day ? day : null;
};

/** The day `y` years, `m` months and `d` days before `day`; 31 March less a month is 28 or 29 February. */
function before(day, { y = 0, m = 0, d = 0 }) {
  const t = utc(day);
  const months = t.getUTCFullYear() * 12 + t.getUTCMonth() - y * 12 - m;
  const year = Math.floor(months / 12);
  const month = months - year * 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(year, month, Math.min(t.getUTCDate(), last)) - d * DAY));
}

const UNITS = [
  ["y", /^(?:y|yr|yrs|year|years|বছর|বৎসর|ব)$/],
  ["m", /^(?:m|mo|mon|mos|month|months|মাস|মা)$/],
  ["w", /^(?:w|wk|wks|week|weeks|সপ্তাহ)$/],
  ["d", /^(?:d|day|days|দিন|দি)$/],
];

/**
 * What staff typed: "35", "5m", "2y 3m", "1.5y", "12d", "3 weeks", "৫ মাস", or
 * a date of birth ("12/03/2024", "2024-03-12").
 * Returns { birthDate, birthPrecision }, or null when it cannot be read.
 */
export function parseAge(text, today = todayBd()) {
  const s = toLatin(String(text ?? "")).trim().toLowerCase();
  if (!s) return null;
  const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (ymd || dmy) {
    const birthDate = ymd ? realDay(+ymd[1], +ymd[2], +ymd[3]) : realDay(+dmy[3], +dmy[2], +dmy[1]);
    return birthDate && birthDate <= today && ageParts(birthDate, today).y <= MAX_YEARS ? { birthDate, birthPrecision: "exact" } : null;
  }
  if (/^\d{1,3}$/.test(s)) return Number(s) <= MAX_YEARS ? { birthDate: before(today, { y: Number(s) }), birthPrecision: "year" } : null;

  const got = {};
  const rest = s.replace(/(\d+(?:\.\d+)?)\s*([a-z\u0980-\u09ff]+)\.?/g, (all, n, word) => {
    const unit = UNITS.find(([, re]) => re.test(word))?.[0];
    if (!unit || unit in got) return all;
    got[unit] = Number(n);
    return "";
  });
  if (!Object.keys(got).length || rest.replace(/[\s,&+]|and|ও/g, "")) return null;
  // Half a year is 6 months; other units are whole.
  let { y = 0, m = 0, w = 0, d = 0 } = got;
  if (![m, w, d].every(Number.isInteger)) return null;
  if (!Number.isInteger(y)) {
    if ("m" in got) return null;
    m = Math.round((y % 1) * 12);
    y = Math.floor(y);
  }
  if (y + (m + (w * 7 + d) / 30.4) / 12 > MAX_YEARS) return null;
  const birthPrecision = "d" in got || "w" in got ? "day" : "m" in got || m ? "month" : "year";
  return { birthDate: before(today, { y, m, d: w * 7 + d }), birthPrecision };
}

/** Whole years, months and days from birth to `on`; a day before birth counts as birth. */
export function ageParts(birthDate, on = todayBd()) {
  const from = String(birthDate).slice(0, 10);
  const to = String(on).slice(0, 10);
  if (to <= from) return { y: 0, m: 0, d: 0 };
  const a = utc(from);
  const b = utc(to);
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  while (months > 0 && addMonths(from, months) > to) months -= 1;
  return { y: Math.floor(months / 12), m: months % 12, d: Math.round((utc(to) - utc(addMonths(from, months))) / DAY) };
}

const addMonths = (day, n) => before(day, { m: -n });

/** Whole years: from the birth date when there is one, else the stored number. */
export function ageYearsOf(p, on) {
  if (p?.birthDate) return ageParts(p.birthDate, on).y;
  return p?.ageYears == null || p.ageYears === "" ? null : Number(p.ageYears);
}

const WORDS = { en: { y: "y", m: "m", d: "d" }, long: { y: "years", m: "months", d: "days" } };

/**
 * The age to show, no more exact than it was given: "35 y", "2 y 3 m", "5 m",
 * "12 d". Months stop at 5 years and days at 3 months, as doctors write it.
 * `style: "long"` writes "5 months".
 */
export function ageText(p, on, style = "en") {
  const words = WORDS[style];
  const part = (n, u) => `${n} ${style === "long" && n === 1 ? words[u].slice(0, -1) : words[u]}`;
  if (!p?.birthDate) return p?.ageYears == null || p.ageYears === "" ? "" : part(Number(p.ageYears), "y");
  const { y, m, d } = ageParts(p.birthDate, on);
  const by = p.birthPrecision ?? "exact";
  if (y >= 5 || (by === "year" && y)) return part(y, "y");
  if (by === "year") return `under ${part(1, "y")}`;
  if (y) return [part(y, "y"), m && part(m, "m")].filter(Boolean).join(" ");
  if (by === "month") return m ? part(m, "m") : `under ${part(1, "m")}`;
  if (m) return [part(m, "m"), m < 3 && d && part(d, "d")].filter(Boolean).join(" ");
  return part(d, "d");
}

/** The same age as it is typed, to edit it: "35", "2y 3m", "12/03/2024". */
export function ageInput(p, on) {
  if (!p?.birthDate) return p?.ageYears == null ? "" : String(p.ageYears);
  if ((p.birthPrecision ?? "exact") === "exact") return String(p.birthDate).slice(0, 10).split("-").reverse().join("/");
  const { y, m, d } = ageParts(p.birthDate, on);
  if (p.birthPrecision === "year") return String(y);
  const text = [y && `${y}y`, m && `${m}m`, p.birthPrecision === "day" && !y && d && `${d}d`].filter(Boolean).join(" ");
  return text || (p.birthPrecision === "day" ? "0d" : "0m");
}
