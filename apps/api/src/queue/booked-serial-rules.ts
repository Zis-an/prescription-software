/** What a change to a booking does to its queue serial: pure, so it is tested without a database. */

import { OPEN_STATUSES, SEEN_STATUSES } from "../appointments/status";

export type SerialStep =
  /** Nothing to change. */
  | "keep"
  /** No serial yet: give one. */
  | "give"
  /** Rebooked for another day or chamber: a new serial there. */
  | "move"
  /** Marked "not here" with the booking, which is confirmed again. */
  | "reopen"
  /** Seen without being called from the queue. */
  | "done"
  /** The patient did not come: stays on the list as "not here". */
  | "skip"
  /** Cancelled, or no longer needed. */
  | "drop";

export function serialStep(
  appt: { status: string; date: string; chamberId: string | null },
  row: { status: string; date: string; chamberId: string } | null,
  opts: { today: string; reopened?: boolean },
): SerialStep {
  if ((OPEN_STATUSES as string[]).includes(appt.status)) {
    if (!appt.chamberId || appt.date < opts.today) return "keep";
    if (!row) return "give";
    if (row.date !== appt.date || row.chamberId !== appt.chamberId) return row.status === "current" ? "keep" : "move";
    return opts.reopened && row.status === "skipped" ? "reopen" : "keep";
  }
  // In the room, seen or not here: the queue already knows.
  if (row?.status !== "waiting") return "keep";
  if (appt.status === "no_show") return "skip";
  return (SEEN_STATUSES as string[]).includes(appt.status) && row.date === opts.today ? "done" : "drop";
}
