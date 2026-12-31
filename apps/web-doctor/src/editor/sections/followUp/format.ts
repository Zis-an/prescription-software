import type { FuContent, RxContentV2 } from "../../content";
import { dateLong, daysBetween, toBnDigits, type PadGroup } from "../shared/padFormat";
import { isFollowUpSet } from "./model";

/** "১ মাস পর" / "২ সপ্তাহ পর" / "১০ দিন পর" */
export function afterDaysBn(days: number): string {
  if (days > 0 && days % 30 === 0) return `${toBnDigits(String(days / 30))} মাস পর`;
  if (days > 0 && days % 7 === 0) return `${toBnDigits(String(days / 7))} সপ্তাহ পর`;
  return `${toBnDigits(String(days))} দিন পর`;
}

/** The tests to bring to the next visit, as the patient reads it; "" when there are none. Same words as the API (prescriptions/content.ts). */
export const nextTestsLine = (fu: FuContent | null | undefined): string => (fu?.tests?.length ? `পরীক্ষা করে আনবেন: ${fu.tests.join(", ")}` : "");

/** "Friday, 15 January 2027" with the Bangla line under it (FEATURE_PLAN §5.9). */
export function formatFollowUp(c: RxContentV2, today: string): PadGroup[] {
  const fu = c.fu;
  if (!isFollowUpSet(fu)) return [{ lines: [] }];
  const days = fu.days ?? (fu.date ? daysBetween(today, fu.date) : null);
  const bn = [days != null && days > 0 ? afterDaysBn(days) : "", ...fu.texts].filter(Boolean).join(", ");
  const [text, ...sub] = [fu.date ? dateLong(fu.date) : "", bn, nextTestsLine(fu)].filter(Boolean);
  return [{ lines: [{ index: 0, text, sub: sub.length ? sub.map((t) => ({ text: t, kind: "sig" as const })) : undefined }] }];
}
