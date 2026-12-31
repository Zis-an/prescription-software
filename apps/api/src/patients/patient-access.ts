import { Prisma, Role, User } from "@prisma/client";
import { todayVisitDateCandidates } from "../common/visit-date";

/** Not shown to assistants. */
export const CLINICAL_FIELDS = { weightKg: true, heightCm: true, bloodGroup: true, chronicMeds: true, allergies: true, conditions: true } as const;

/** The patient as this caller may see them. */
export function patientFor<T extends object>(user: Pick<User, "role">, patient: T): T {
  if (user.role !== Role.ASSISTANT) return patient;
  return Object.fromEntries(Object.entries(patient).filter(([k]) => !(k in CLINICAL_FIELDS))) as T;
}

/**
 * A doctor's own patients: registered or prescribed for by them, booked with
 * them, or given a serial in a chamber no other doctor uses. Keep in step with
 * `minePatient`, the same rule in SQL.
 */
export function ownPatients(doctorId: string): Prisma.PatientWhereInput[] {
  return [
    { ownerDoctorId: doctorId },
    { prescriptions: { some: { doctorId } } },
    { appointments: { some: { doctorId, status: { not: "cancelled" } } } },
    { queueItems: { some: { chamber: { users: { some: { userId: doctorId }, none: { userId: { not: doctorId }, user: { role: Role.DOCTOR } } } } } } },
  ];
}

/**
 * A doctor's own patients: registered by them, prescribed for by them, booked
 * with them, or given a serial in a chamber no other doctor uses. A serial does
 * not name its doctor, so in a shared chamber it does not make a patient theirs.
 * `p` is the patients table. Keep in step with `ownPatients`.
 */
export const minePatient = (doctorId: string) => Prisma.sql`p.deleted_at IS NULL AND (
  p.owner_doctor_id = ${doctorId}
  OR EXISTS (SELECT 1 FROM prescriptions r WHERE r.patient_id = p.id AND r.doctor_id = ${doctorId})
  OR EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.id AND a.doctor_id = ${doctorId} AND a.status <> 'cancelled')
  OR EXISTS (
    SELECT 1 FROM queue_items q JOIN user_chambers uc ON uc.chamber_id = q.chamber_id
    WHERE q.patient_id = p.id AND uc.user_id = ${doctorId}
      AND NOT EXISTS (
        SELECT 1 FROM user_chambers o JOIN users u ON u.id = o.user_id
        WHERE o.chamber_id = q.chamber_id AND o.user_id <> ${doctorId} AND u.role = 'DOCTOR'
      )
  )
)`;

/**
 * Prisma filter: patients this caller may search, open, or prescribe for.
 * Deleted patients are never among them. `at` is when the work was done, for
 * what was written offline and arrives on a later day.
 */
export function patientWhereFor(user: User, at?: Date): Prisma.PatientWhereInput {
  return { AND: [{ deletedAt: null }, patientAccess(user, at)] };
}

/**
 * Patients a search lists. For a doctor, the same as their Patients list:
 * today's serials and open drafts have their own places to be opened from.
 */
export function patientSearchWhere(user: User): Prisma.PatientWhereInput {
  if (user.role !== Role.DOCTOR) return patientWhereFor(user);
  return { deletedAt: null, OR: ownPatients(user.id) };
}

/**
 * Patients a prescription written offline is accepted for. Wider than
 * patientAccess: the computer may still hold a chamber or clinic patient from
 * before, and a prescription already given to a patient must not be lost.
 * Also decides who is told that a patient was deleted.
 */
export function offlineRxAccess(user: User): Prisma.PatientWhereInput {
  if (user.role !== Role.DOCTOR) return patientAccess(user);
  return {
    OR: [
      patientAccess(user),
      { queueItems: { some: { chamber: { users: { some: { userId: user.id } } } } } },
      ...(user.clinicId
        ? [{ ownerDoctor: { clinicId: user.clinicId } }, { queueItems: { some: { chamber: { users: { some: { user: { clinicId: user.clinicId } } } } } } }]
        : []),
    ],
  };
}

/** The same patients with the deleted ones. */
export function patientAccess(user: User, at = new Date()): Prisma.PatientWhereInput {
  if (user.role === Role.SUPER_ADMIN || (user.role === Role.ADMIN && !user.clinicId)) return {};

  if (user.role === Role.ADMIN && user.clinicId) {
    return {
      OR: [
        { ownerDoctor: { clinicId: user.clinicId } },
        { queueItems: { some: { chamber: { users: { some: { user: { clinicId: user.clinicId } } } } } } },
        { prescriptions: { some: { doctor: { clinicId: user.clinicId } } } },
      ],
    };
  }

  if (user.role === Role.DOCTOR) {
    return {
      OR: [
        ...ownPatients(user.id),
        // A serial does not name its doctor: in a shared chamber the patient is open to its doctors that day only.
        { queueItems: { some: { visitDate: { in: todayVisitDateCandidates(at) }, chamber: { users: { some: { userId: user.id } } } } } },
        // Work this doctor has begun stays open until it is signed or dropped.
        { rxDrafts: { some: { doctorId: user.id, deletedAt: null } } },
      ],
    };
  }

  if (user.role === Role.ASSISTANT) {
    const chambers = { users: { some: { userId: user.id } } };
    return {
      OR: [
        { queueItems: { some: { chamber: chambers } } },
        { ownerDoctor: { chambers: { some: { chamber: chambers } } } },
        { prescriptions: { some: { chamber: chambers } } },
      ],
    };
  }

  return { id: { in: [] } };
}
