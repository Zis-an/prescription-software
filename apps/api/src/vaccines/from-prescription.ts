/**
 * Vaccines marked as given on a prescription go to the patient's Immunisation
 * record in the same step as signing. An item keeps its id from the editor, so
 * signing a changed prescription again corrects the same dose, and one taken
 * off it is removed.
 */

import type { Prisma } from "@prisma/client";
import { asDate, clinicDay, isoDay } from "../appointments/follow-up";
import type { VaxItem } from "../prescriptions/content";

type WithVax = { vax?: VaxItem[] } | null | undefined;

const givenOf = (c: WithVax) => (Array.isArray(c?.vax) ? c.vax : []).filter((v) => v.status === "given" && v.id);

/** The doses to keep, and the ids an earlier version of the prescription recorded that are gone now. */
export function vaccineChanges(content: WithVax, previous: WithVax, today: string) {
  const keep = givenOf(content).map((v) => ({
    id: v.id!,
    code: v.code ?? null,
    name: v.label,
    dose: v.dose ?? null,
    // A day that has not come, or does not exist, is a slip: the day of signing is the latest it can be.
    givenOn: v.date && isoDay(v.date) && v.date <= today ? v.date : today,
    brand: v.brand ?? null,
    batchNo: v.batchNo ?? null,
    note: v.note ?? null,
  }));
  const ids = new Set(keep.map((k) => k.id));
  return { keep, gone: givenOf(previous).map((v) => v.id!).filter((id) => !ids.has(id)) };
}

/** `previousId`: the prescription this one replaces. Call before the new one is created, in its transaction. */
export async function recordVaccines(tx: Prisma.TransactionClient, rx: { doctorId: string; patientId: string; content: WithVax; previousId?: string; signedAt?: Date }) {
  const { doctorId, patientId } = rx;
  const before = rx.previousId ? await tx.prescription.findFirst({ where: { id: rx.previousId, doctorId, patientId }, select: { content: true } }) : null;
  const { keep, gone } = vaccineChanges(rx.content, before?.content as WithVax, clinicDay(rx.signedAt ?? new Date()));
  const own = { patientId, doctorId };
  const earlier = new Map(givenOf(before?.content as WithVax).map((v) => [v.id!, v]));
  for (const was of gone.length ? await tx.patientVaccine.findMany({ where: { id: { in: gone }, ...own } }) : []) {
    await tx.patientVaccine.delete({ where: { id: was.id } });
    await tx.auditLog.create({
      data: { actorId: doctorId, action: "vaccine.delete", entityType: "PatientVaccine", entityId: was.id, meta: { patientId, name: was.name, dose: was.dose, givenOn: was.givenOn?.toISOString().slice(0, 10) ?? null, batchNo: was.batchNo, from: "prescription" } },
    });
  }
  for (const { id, code, name, dose, givenOn, ...details } of keep) {
    const day = { ...details, givenOn: asDate(givenOn) };
    let { count } = await tx.patientVaccine.updateMany({ where: { id, ...own, code, dose }, data: day });
    // Another day can make it another dose (MR before nine months is the early one): the record follows.
    const was = earlier.get(id);
    if (!count && was && ((was.code ?? null) !== code || (was.dose ?? null) !== dose)) {
      const taken = code && dose != null ? await tx.patientVaccine.count({ where: { patientId, code, dose } }) : 0;
      if (!taken) ({ count } = await tx.patientVaccine.updateMany({ where: { id, ...own, code: was.code ?? null, dose: was.dose ?? null }, data: { ...day, code, name, dose } }));
    }
    // Recorded already, here or by another doctor: the first record stays.
    if (!count) await tx.patientVaccine.createMany({ data: [{ id, ...own, code, name, dose, ...day }], skipDuplicates: true });
  }
}
