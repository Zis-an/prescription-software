import { Prisma } from "@prisma/client";
import { asDate, clinicDay } from "../appointments/follow-up";
import { OPEN_STATUSES, payable } from "../appointments/status";
import { allocateQueueSerial, withSerialRetry } from "../common/queue-serial";
import { visitDateFromClient } from "../common/visit-date";
import type { PrismaService } from "../prisma/prisma.service";
import { serialStep } from "./booked-serial-rules";
import { lockQueue } from "./queue-flow";
import { feeFor } from "./queue-rules";

/** The place a new row takes: after everyone staff have arranged (the column's default). */
const AT_END = 1_000_000;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

const WITH_ROW = {
  doctor: { select: { chambers: { select: { chamberId: true } } } },
  queueItem: true,
} as const;
type Booked = Prisma.AppointmentGetPayload<{ include: typeof WITH_ROW }>;

/** Where the visit happens. A booking without a chamber belongs to the doctor's only one. */
function chamberOf(a: Booked): string | null {
  return a.chamberId ?? (a.doctor.chambers.length === 1 ? a.doctor.chambers[0].chamberId : null);
}

export type SyncOptions = {
  /** This appointment's type or fee was changed: an unpaid, waiting serial takes them over. */
  refresh?: string;
  /** This appointment was cancelled or missed, and is confirmed again. */
  reopened?: string;
};

/**
 * Keeps the queue serials of a patient's bookings (with one doctor, or all) in
 * step: a serial for each open booking from today on, in the order they were
 * booked, and none for those cancelled or seen earlier. Safe to run again at
 * any time. Returns the chambers whose queue changed.
 */
export async function syncBookedSerials(prisma: PrismaService, who: { patientId: string; doctorId?: string }, opts: SyncOptions = {}): Promise<string[]> {
  const today = clinicDay(new Date());
  const where: Prisma.AppointmentWhereInput = { ...who, date: { gte: asDate(today) } };
  const find = (db: Prisma.TransactionClient) => db.appointment.findMany({ where, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: WITH_ROW });

  return withSerialRetry(() =>
    prisma.$transaction(async (tx) => {
      // Every chamber involved is locked, always in the same order; then read again.
      const chambers = new Set((await find(tx)).flatMap((a) => [chamberOf(a), a.queueItem?.chamberId]).filter((c): c is string => !!c));
      for (const c of [...chambers].sort()) await lockQueue(tx, c);
      const changed = new Set<string>();

      for (const a of await find(tx)) {
        const chamberId = chamberOf(a);
        const row = a.queueItem;
        // Moved to another chamber in between: the next change picks it up.
        if (chamberId && !chambers.has(chamberId)) continue;
        const step = serialStep(
          { status: a.status, date: dayOf(a.date), chamberId },
          row && { status: row.status, date: dayOf(row.visitDate), chamberId: row.chamberId },
          { today, reopened: opts.reopened === a.id },
        );
        const paid = () => tx.visitFeeReceipt.count({ where: { queueItemId: row!.id, status: "ISSUED" } });

        if (step === "keep") {
          if (row?.status === "waiting" && opts.refresh === a.id && !(await paid())) {
            await tx.queueItem.update({ where: { id: row.id }, data: await terms(tx, a, row.chamberId) });
            changed.add(row.chamberId);
          }
          continue;
        }
        if (row) changed.add(row.chamberId);
        if (chamberId) changed.add(chamberId);

        if (step === "give" || step === "move") {
          const visitDate = visitDateFromClient(dayOf(a.date));
          // Already on that day's list, as a walk-in or with another doctor here: one serial is enough.
          const there = await tx.queueItem.findFirst({
            where: { chamberId: chamberId!, patientId: a.patientId, visitDate, status: { in: ["waiting", "current"] }, NOT: row ? { id: row.id } : undefined },
            select: { id: true, appointmentId: true },
          });
          if (there && !(row && (await paid()))) {
            if (row) await tx.queueItem.delete({ where: { id: row.id } });
            if (!there.appointmentId) await tx.queueItem.update({ where: { id: there.id }, data: { appointmentId: a.id } });
            continue;
          }
          const serial = await allocateQueueSerial(tx, chamberId!, visitDate);
          if (row) {
            await tx.queueItem.update({
              where: { id: row.id },
              data: {
                chamberId: chamberId!,
                visitDate,
                serial,
                status: "waiting",
                position: AT_END,
                calledAt: null,
                callCount: 0,
                // The same change may have set another fee; another chamber has its own.
                ...((opts.refresh === a.id || row.chamberId !== chamberId) && !(await paid()) ? await terms(tx, a, chamberId!) : {}),
              },
            });
          } else {
            await tx.queueItem.create({
              data: { chamberId: chamberId!, patientId: a.patientId, appointmentId: a.id, visitDate, serial, status: "waiting", ...(await terms(tx, a, chamberId!)) },
            });
          }
        } else if (step === "reopen") {
          const fresh = opts.refresh === a.id && !(await paid()) ? await terms(tx, a, row!.chamberId) : {};
          await tx.queueItem.update({ where: { id: row!.id }, data: { status: "waiting", position: AT_END, ...fresh } });
        }
        else if (step === "done") await tx.queueItem.update({ where: { id: row!.id }, data: { status: "done" } });
        else if (step === "skip") await tx.queueItem.update({ where: { id: row!.id }, data: { status: "skipped" } });
        else {
          // Another doctor here still expects the patient that day: the serial is theirs now.
          const heir = await tx.appointment.findFirst({
            where: { patientId: a.patientId, chamberId: row!.chamberId, date: a.date, status: { in: OPEN_STATUSES }, queueItem: null, NOT: { id: a.id } },
            select: { id: true },
          });
          if (heir) await tx.queueItem.update({ where: { id: row!.id }, data: { appointmentId: heir.id } });
          // A paid visit keeps its record, with the receipt.
          else if (await paid()) await tx.queueItem.update({ where: { id: row!.id }, data: { status: "skipped" } });
          else await tx.queueItem.delete({ where: { id: row!.id } });
        }
      }
      return [...changed];
    }),
  );
}

/** The visit type and the fee agreed at booking, else the chamber's fee for the type. */
async function terms(tx: Prisma.TransactionClient, a: Booked, chamberId: string) {
  const visitType = a.visitType ?? "followup";
  const chamber = await tx.chamber.findUniqueOrThrow({ where: { id: chamberId }, select: { feeBdt: true, feeFollowupBdt: true, feeReportBdt: true } });
  return { visitType, feeBdt: payable(a.feeBdt, a.discountBdt) ?? feeFor(chamber, visitType) };
}

/**
 * Gives serials to today's bookings that have none yet: booked before serials
 * came with the booking, or when giving one failed. In booking order.
 */
export async function giveMissingSerials(prisma: PrismaService, chamberId: string): Promise<boolean> {
  const day = asDate(clinicDay(new Date()));
  const missing = await prisma.appointment.findMany({
    where: {
      status: { in: OPEN_STATUSES },
      date: day,
      OR: [{ chamberId }, { chamberId: null, doctor: { chambers: { some: { chamberId }, every: { chamberId } } } }],
      patient: { deletedAt: null, queueItems: { none: { chamberId, visitDate: day } } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { patientId: true, doctorId: true },
  });
  // Only a real change is announced: each announcement reloads the list, which asks here again.
  let gave = false;
  for (const m of missing) if ((await syncBookedSerials(prisma, m)).length) gave = true;
  return gave;
}
