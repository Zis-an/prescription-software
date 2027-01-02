import { CHILD, HEPB, HPV, isEarlyMr, MR_EARLY, OTHERS, schedule, TETANUS, type Given, type Person, type Row } from "../../../patients/vaccines/schedule.ts";
import type { RxContentV2, VaxItem } from "../../content";

const COURSES = [...CHILD, ...HPV, ...TETANUS, ...HEPB];
const MR1 = CHILD.find((d) => d.code === "mr" && d.dose === 1)!;
/** Names offered in the search box: the courses, then the vaccines without one. */
export const VAX_NAMES = [...new Set([...COURSES.map((d) => d.name), ...OTHERS])];

export const countVax = (c: RxContentV2): number => c.vax.length;

/** The dose number only for a vaccine of several doses. */
export const vaxName = (it: Pick<VaxItem, "label" | "code" | "dose">): string => (it.dose && COURSES.filter((d) => d.code === it.code).length > 1 ? `${it.label} ${it.dose}` : it.label);

const has = (list: readonly { code?: string | null; dose?: number | null }[], d: { code: string; dose: number }) => list.some((x) => x.code === d.code && x.dose === d.dose);

/**
 * A vaccine added by name. One of a course becomes its next dose, so the
 * Immunisation tab counts it. Advised at first: the doctor says when it is given.
 */
export function newVax(name: string, given: readonly Given[], items: readonly VaxItem[]): VaxItem {
  const label = name.trim();
  const course = COURSES.filter((d) => d.name.toLowerCase() === label.toLowerCase());
  const next = course.find((d) => !has(given, d) && !has(items, d));
  return { id: crypto.randomUUID(), ...(next ? { label: next.name, code: next.code, dose: next.dose } : { label }), status: "advised" };
}

/** A dose of the schedule: one still to come carries its due date. */
export const vaxOfRow = (r: Row): VaxItem => ({ id: crypto.randomUUID(), label: r.name, code: r.code, dose: r.dose, status: "advised", ...(r.state === "next" && r.due ? { date: r.due } : {}) });

/** What is due for this patient, then the nearest doses to come; not what is on the prescription already. */
export function offered(p: Person, given: readonly Given[], items: readonly VaxItem[], today: string): Row[] {
  const rows = schedule(p, given, today).filter((r) => !has(items, r));
  // A later dose only once the one before it is given, or is on this prescription: no dose is skipped by a slip.
  const follows = (r: Row) => r.dose === 1 || has(given, { ...r, dose: r.dose - 1 }) || has(items, { ...r, dose: r.dose - 1 });
  const soonest = rows.filter((r) => r.state === "next" && follows(r)).map((r) => r.due!).sort()[0];
  return [...rows.filter((r) => r.state === "late" || r.state === "now"), ...rows.filter((r) => r.state === "open" && r.dose === 1), ...rows.filter((r) => r.state === "next" && r.due === soonest && follows(r))];
}

/** Given on a day, or only advised (`on` null). MR before 9 months becomes the early, extra dose. */
export function setGiven(it: VaxItem, on: string | null, p: Person): Partial<VaxItem> {
  const isMr1 = it.code === MR_EARLY.code || (it.code === MR1.code && it.dose === 1);
  const early = isMr1 && isEarlyMr(p, MR1, on);
  const name = !isMr1 ? {} : early ? { code: MR_EARLY.code, label: MR_EARLY.name, dose: undefined } : { code: MR1.code, label: MR1.name, dose: 1 };
  return on ? { ...name, status: "given", date: on } : { ...name, status: "advised", date: undefined, brand: undefined, batchNo: undefined };
}
