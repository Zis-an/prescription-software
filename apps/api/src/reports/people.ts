/** Who the patients of a period were: new or returning, and by age and sex. Pure. */

/** `n` patients alike. The sex as recorded, in lower case. */
export type Seen = { returning: boolean; sex: string | null; age: number | null; n: number };
export type Sexes = { female: number; male: number; other: number };
export type People = { first: number; returning: number; ages: ({ label: string } & Sexes)[] };

/** The last age of each group; patients without an age come after them. */
const GROUPS: [label: string, last: number][] = [
  ["0–4", 4],
  ["5–17", 17],
  ["18–39", 39],
  ["40–59", 59],
  ["60+", Infinity],
];
export const NO_AGE = "No age";

export function people(rows: readonly Seen[]): People {
  const ages = [...GROUPS.map(([label]) => label), NO_AGE].map((label) => ({ label, female: 0, male: 0, other: 0 }));
  const out: People = { first: 0, returning: 0, ages };
  for (const r of rows) {
    out[r.returning ? "returning" : "first"] += r.n;
    const at = r.age === null || r.age < 0 ? GROUPS.length : GROUPS.findIndex(([, last]) => r.age! <= last);
    const sex = /^f/.test(r.sex ?? "") ? "female" : /^m/.test(r.sex ?? "") ? "male" : "other";
    ages[at][sex] += r.n;
  }
  return out;
}
