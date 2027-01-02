import type { RxLine } from "../../content";
import { toBnDigits } from "../shared/padFormat.ts";
import { parseDuration, parseSlots } from "./dose.ts";
import { DEFAULT_JOINER, stepAsLine } from "./steps.ts";

/**
 * How a medicine is given (`route`) and how much to buy (`supply`). Both are
 * optional: a line without them prints as before.
 */

export type RouteDef = { value: string; label: string; labelBn: string };

/** A route may also be free text the doctor typed. */
export const ROUTES: RouteDef[] = [
  { value: "oral", label: "Oral", labelBn: "মুখে" },
  { value: "sl", label: "Under the tongue (SL)", labelBn: "জিহ্বার নিচে" },
  { value: "iv", label: "IV", labelBn: "শিরায় (IV)" },
  { value: "iv_infusion", label: "IV infusion", labelBn: "স্যালাইনের মাধ্যমে (IV infusion)" },
  { value: "im", label: "IM", labelBn: "মাংসপেশিতে (IM)" },
  { value: "sc", label: "SC", labelBn: "চামড়ার নিচে (SC)" },
  { value: "id", label: "Intradermal (ID)", labelBn: "চামড়ার মধ্যে (ID)" },
  { value: "ia", label: "Into the joint (IA)", labelBn: "জয়েন্টে (IA)" },
  { value: "inhaled", label: "Inhaled", labelBn: "শ্বাসের সাথে" },
  { value: "neb", label: "Nebuliser", labelBn: "নেবুলাইজারে" },
  { value: "eye", label: "Eye", labelBn: "চোখে" },
  { value: "ear", label: "Ear", labelBn: "কানে" },
  { value: "nose", label: "Nose", labelBn: "নাকে" },
  { value: "skin", label: "On the skin", labelBn: "ত্বকে" },
  { value: "rectal", label: "Rectal (PR)", labelBn: "পায়ুপথে" },
  { value: "vaginal", label: "Vaginal (PV)", labelBn: "যোনিপথে" },
];

const FIRST: Record<string, string[]> = {
  tab: ["oral", "sl", "vaginal"],
  cap: ["oral", "inhaled"],
  syrup: ["oral"],
  susp: ["oral"],
  inj: ["iv", "im", "sc", "iv_infusion", "id", "ia"],
  drop: ["eye", "ear", "nose", "oral"],
  cream: ["skin", "vaginal", "rectal"],
  oint: ["skin", "eye", "rectal"],
  inhaler: ["inhaled", "nose"],
  supp: ["rectal", "vaginal"],
};

/** The routes that suit a form come first, the others behind "…". */
export function routesFor(form: string): { first: RouteDef[]; rest: RouteDef[] } {
  const keys = FIRST[form] ?? ["oral", "neb", "skin"];
  return { first: keys.map((k) => ROUTES.find((r) => r.value === k)!), rest: ROUTES.filter((r) => !keys.includes(r.value)) };
}

/** An injection has no usual way in: the card asks for it. */
export const needsRoute = (line: Pick<RxLine, "form" | "route">) => line.form === "inj" && !line.route;

export const routeBn = (route: string | undefined): string => (route ? (ROUTES.find((r) => r.value === route)?.labelBn ?? route) : "");

const FRACTION: Record<string, number> = { "¼": 0.25, "⅓": 1 / 3, "½": 0.5, "¾": 0.75 };
const slotNumber = (s: string) => Number(s.replace(/[¼⅓½¾]/, "") || 0) + (FRACTION[s.slice(-1)] ?? 0);

/** Units sold one by one. A bottle, tube or inhaler is not counted from the dose. */
const COUNTED: Record<string, "whole" | "sum"> = { tablet: "sum", capsule: "sum", tab: "sum", cap: "sum", amp: "whole", vial: "whole" };
const DAYS = { d: 1, w: 7, m: 30 } as const;
/** "Once a week", "every other day": the dose is not for each day. */
const NOT_DAILY = /সপ্তাহ|মাসে|একদিন পর|এক দিন পর|দিন পর পর|দিন অন্তর|week|month|alternate|every other|every \d|fortnight/i;
/** These follow on from the dose before; "or" and "if needed" do not add up. */
const FOLLOWS = new Set([DEFAULT_JOINER, "তারপর", "then", ""]);

function countRow(l: Pick<RxLine, "dose" | "unit" | "timing" | "duration" | "note">): number | null {
  const how = COUNTED[l.unit];
  const slots = parseSlots(l.dose);
  const time = parseDuration(l.duration);
  if (!how || !slots || !time || !("n" in time) || !time.n) return null;
  if (l.timing.split(",").some((t) => t.trim() === "prn") || NOT_DAILY.test(`${l.timing} ${l.note ?? ""}`)) return null;
  // What is left in an opened ampoule or vial is thrown away.
  const daily = slots.map(slotNumber).reduce((a, n) => a + (how === "whole" ? Math.ceil(n - 1e-9) : n), 0);
  return daily * DAYS[time.unit] * time.n || null;
}

/**
 * Total to buy for the whole course, or null when it is not certain: as
 * needed, continue, not daily, a bottle or tube, or a step that is an
 * alternative or another medicine.
 */
export function supplyCount(line: RxLine): { n: number; unit: string } | null {
  const steps = (line.steps ?? []).filter((s) => s.dose.trim() || s.duration.trim() || s.med);
  if (steps.some((s) => s.med || s.unit !== line.unit || !FOLLOWS.has(s.joiner.trim().toLowerCase()))) return null;
  let total = 0;
  for (const row of [line, ...steps.map((s) => stepAsLine(line, s))]) {
    const n = countRow(row);
    if (n === null) return null;
    total += n;
  }
  return { n: Math.ceil(total - 1e-6), unit: line.unit };
}

const UNIT_BN: Record<string, string> = { tablet: "টি", capsule: "টি", tab: "tab", cap: "cap", amp: "অ্যাম্পুল", vial: "ভায়াল" };

/** What `supply` stands for: "auto" is worked out each time, so it follows the dose; other text is as typed. */
export function supplyText(line: RxLine): string {
  if (line.supply !== "auto") return line.supply?.trim() ?? "";
  const c = supplyCount(line);
  return c ? `${c.n} ${UNIT_BN[c.unit]}` : "";
}

/** "মোট ২১ টি" */
export const supplyBn = (line: RxLine): string => {
  const t = supplyText(line);
  return t ? `মোট ${toBnDigits(t)}${/^\d+$/.test(t) ? " টি" : ""}` : "";
};
