/**
 * A doctor's reports. Basic, in every plan: how many prescriptions, patients and
 * appointments, by day, week or month. Advanced, in some plans: who the patients
 * were, what was found and prescribed, busy hours, follow-ups and income.
 */

import { BadRequestException, Controller, Get, Module, Query, Req, UseGuards } from "@nestjs/common";
import { Prisma, PrescriptionStatus, Role, VisitFeeReceiptStatus, type User } from "@prisma/client";
import { IsIn, IsOptional, IsString, IsUUID } from "class-validator";
import { clinicDay } from "../appointments/follow-up";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { assertChamberAccess } from "../common/clinic-scope";
import { assertFeature, featureOn } from "../org/feature-locks";
import { loadEffectiveOrgControls } from "../org/org.module";
import { PrismaService } from "../prisma/prisma.service";
import { beforeOf, outcomes, rangeOf, steps, sumBy } from "./advanced";
import { people, type Seen } from "./people";
import { addDays, periods, soFar, topNames, UNITS, type Period, type Unit } from "./periods";

class ReportQuery {
  @IsOptional() @IsIn(UNITS) unit?: Unit;
  @IsOptional() @IsUUID() chamberId?: string;
}

class AdvancedQuery {
  @IsString() from!: string;
  @IsString() to!: string;
  @IsOptional() @IsUUID() chamberId?: string;
}

/** How many names the Advanced lists show. */
const TOP = 10;

type Counts = { prescriptions: number; patients: number; newPatients: number; appointments: number };

/** Midnight in the clinic (UTC+6), as stored. */
const midnight = (day: string) => new Date(`${day}T00:00:00+06:00`);
/** The same for raw SQL: the columns hold UTC without a zone, whatever zone the database runs in. */
const utc = (day: string) => midnight(day).toISOString().slice(0, 19);

@Controller("reports")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.DOCTOR)
class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("basic")
  async basic(@Req() req: { user: User }, @Query() q: ReportQuery) {
    const unit = q.unit ?? "week";
    if (q.chamberId) await assertChamberAccess(this.prisma, req.user, q.chamberId);
    const today = clinicDay(new Date());
    const { now, before } = soFar(unit, today);
    const bars = periods(unit, today);
    const [counts, texts, medicines] = await Promise.all([
      this.counts(req.user.id, q.chamberId, [...bars, now, before]),
      this.prisma.prescription.findMany({
        where: { ...this.signed(req.user.id, q.chamberId, now), diagnosis: { not: null } },
        select: { diagnosis: true },
        take: 5000,
      }),
      this.prisma.medicationLine.groupBy({
        by: ["brand"],
        where: { prescription: this.signed(req.user.id, q.chamberId, now) },
        _count: { brand: true },
        orderBy: [{ _count: { brand: "desc" } }, { brand: "asc" }],
        take: 5,
      }),
    ]);
    return {
      unit,
      today,
      periods: bars.map((p, i) => ({ ...p, ...counts[i] })),
      now: { ...now, ...counts[bars.length] },
      before: { ...before, ...counts[bars.length + 1] },
      topDiagnoses: topNames(texts.map((t) => t.diagnosis)),
      topMedicines: medicines.map((m) => ({ name: m.brand, count: m._count.brand })),
    };
  }

  @Get("advanced")
  async advanced(@Req() req: { user: User }, @Query() q: AdvancedQuery) {
    const controls = await loadEffectiveOrgControls(this.prisma, req.user);
    assertFeature(controls, "advancedReports", "Advanced reports are not in your clinic plan");
    const me = req.user.id;
    const at = q.chamberId;
    if (at) await assertChamberAccess(this.prisma, req.user, at);
    const today = clinicDay(new Date());
    const range = rangeOf(q.from, q.to, today);
    if (typeof range === "string") throw new BadRequestException(range);
    const before = beforeOf(range);
    const { unit, list } = steps(range);
    const fees = featureOn(controls, "visitFees");

    const [counts, lines, seen, complaints, diagnoses, tests, medicines, hours, daily, booked, income, earlier, chambers] = await Promise.all([
      this.counts(me, at, [range, before]),
      this.prisma.medicationLine.count({ where: { prescription: this.signed(me, at, range) } }),
      this.seen(me, at, range),
      this.names(me, at, range, "$.cc[*]", Prisma.sql`r.chief_complaint`),
      this.names(me, at, range, "$.dx[*]", Prisma.sql`r.diagnosis`),
      this.names(me, at, range, '$.inv[*] ? (@.mode == "advised")', Prisma.sql`NULL`),
      this.prisma.medicationLine.groupBy({
        by: ["brand"],
        where: { prescription: this.signed(me, at, range) },
        _count: { brand: true },
        orderBy: [{ _count: { brand: "desc" } }, { brand: "asc" }],
        take: TOP,
      }),
      this.prisma.$queryRaw<{ day: number; hour: number; n: number }[]>`
        SELECT extract(dow FROM r.signed_at + interval '6 hours')::int AS day, extract(hour FROM r.signed_at + interval '6 hours')::int AS hour, count(*)::int AS n
        FROM prescriptions r WHERE ${this.signedSql(me, at, range)} GROUP BY 1, 2`,
      this.prisma.$queryRaw<{ day: string; n: number }[]>`
        SELECT to_char(r.signed_at + interval '6 hours', 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM prescriptions r WHERE ${this.signedSql(me, at, range)} GROUP BY 1`,
      this.prisma.$queryRaw<{ status: string; day: string; follow: boolean; n: number }[]>`
        SELECT a.status, to_char(a.date, 'YYYY-MM-DD') AS day, a.from_day IS NOT NULL AS follow, count(*)::int AS n
        FROM appointments a WHERE a.doctor_id = ${me} AND a.date BETWEEN ${range.from}::date AND ${range.to}::date
          ${at ? Prisma.sql`AND a.chamber_id = ${at}` : Prisma.empty} GROUP BY 1, 2, 3`,
      fees ? this.income(me, at, range) : [],
      fees ? this.income(me, at, before) : [],
      this.prisma.$queryRaw<{ id: string | null; name: string | null; prescriptions: number; patients: number }[]>`
        SELECT r.chamber_id AS id, c.name, count(*)::int AS prescriptions, count(DISTINCT r.patient_id)::int AS patients
        FROM prescriptions r LEFT JOIN chambers c ON c.id = r.chamber_id
        WHERE ${this.signedSql(me, at, range)} GROUP BY 1, 2`,
    ]);

    const rx = sumBy(list, daily);
    const taka = sumBy(list, income);
    const total = (rows: { n: number }[]) => rows.reduce((sum, r) => sum + r.n, 0);
    // A chamber may have income and no prescription, or the other way round.
    const places = new Map(chambers.map((c) => [c.id, { name: c.name, prescriptions: c.prescriptions, patients: c.patients, income: 0 }]));
    for (const r of income) {
      const place = places.get(r.chamberId) ?? { name: r.chamber, prescriptions: 0, patients: 0, income: 0 };
      places.set(r.chamberId, { ...place, income: place.income + r.n });
    }
    const top = (rows: { names: string | null }[]) => topNames(rows.map((r) => r.names), TOP);
    return {
      ...range,
      before,
      unit,
      now: { prescriptions: counts[0].prescriptions, patients: counts[0].patients, medicines: lines, income: fees ? total(income) : null },
      earlier: { prescriptions: counts[1].prescriptions, patients: counts[1].patients, income: fees ? total(earlier) : null },
      steps: list.map((p, i) => ({ ...p, prescriptions: rx[i], income: fees ? taka[i] : null })),
      people: people(seen),
      topComplaints: top(complaints),
      topDiagnoses: top(diagnoses),
      topTests: top(tests),
      topMedicines: medicines.map((m) => ({ name: m.brand, count: m._count.brand })),
      hours,
      followUps: outcomes(booked.filter((b) => b.follow), today),
      appointments: outcomes(booked.filter((b) => !b.follow), today),
      chambers: [...places.values()].map((c) => ({ ...c, name: c.name ?? "No chamber", income: fees ? c.income : null })).sort((a, b) => b.prescriptions - a.prescriptions || a.name.localeCompare(b.name)),
    };
  }

  /** Visit fees and dental payments less refunds, by day and chamber: as Accounts > Income counts them. */
  private income(doctorId: string, chamberId: string | undefined, p: Period) {
    const at = chamberId ? Prisma.sql`AND x.chamber_id = ${chamberId}` : Prisma.empty;
    const issued = Prisma.sql`${VisitFeeReceiptStatus.ISSUED}::"VisitFeeReceiptStatus"`;
    return this.prisma.$queryRaw<{ day: string; chamberId: string | null; chamber: string | null; n: number }[]>`
      SELECT to_char(m.day, 'YYYY-MM-DD') AS day, m.chamber_id AS "chamberId", c.name AS chamber, sum(m.n)::int AS n FROM (
        SELECT x.visit_date AS day, x.chamber_id, x.fee_bdt AS n FROM visit_fee_receipts x
        WHERE x.doctor_id = ${doctorId} AND x.status = ${issued} AND x.visit_date BETWEEN ${p.from}::date AND ${p.to}::date ${at}
        UNION ALL
        SELECT x.paid_on, x.chamber_id, CASE WHEN x.kind = 'refund' THEN -x.amount_bdt ELSE x.amount_bdt END FROM treatment_payments x
        WHERE x.doctor_id = ${doctorId} AND x.status = ${issued} AND x.paid_on BETWEEN ${p.from}::date AND ${p.to}::date ${at}
      ) m LEFT JOIN chambers c ON c.id = m.chamber_id GROUP BY 1, 2, 3`;
  }

  /** Signed in the period; an edited prescription's older version is not counted again. */
  private signed(doctorId: string, chamberId: string | undefined, p: Period): Prisma.PrescriptionWhereInput {
    return { doctorId, chamberId, status: PrescriptionStatus.SIGNED, signedAt: { gte: midnight(p.from), lt: midnight(addDays(p.to, 1)) } };
  }

  /** `signed` for raw SQL, on prescriptions `r`. */
  private signedSql(doctorId: string, chamberId: string | undefined, p: Period) {
    return Prisma.sql`r.doctor_id = ${doctorId} AND r.status = ${PrescriptionStatus.SIGNED}::"PrescriptionStatus"
      AND r.signed_at >= ${utc(p.from)}::timestamp AND r.signed_at < ${utc(addDays(p.to, 1))}::timestamp
      ${chamberId ? Prisma.sql`AND r.chamber_id = ${chamberId}` : Prisma.empty}`;
  }

  /** What a section lists, one a line for each prescription: the names, else the text as written. */
  private names(doctorId: string, chamberId: string | undefined, p: Period, path: string, text: Prisma.Sql) {
    return this.prisma.$queryRaw<{ names: string | null }[]>`
      SELECT COALESCE((SELECT string_agg(i->>'label', chr(10)) FROM jsonb_path_query(r.content, ${path}::jsonpath) i), ${text}) AS names
      FROM prescriptions r WHERE ${this.signedSql(doctorId, chamberId, p)} LIMIT 20000`;
  }

  /**
   * The patients prescribed for, each once, by sex and the age they had then.
   * `returning`: this doctor wrote for them before, in whichever chamber.
   */
  private seen(doctorId: string, chamberId: string | undefined, p: Period) {
    return this.prisma.$queryRaw<Seen[]>`
      SELECT v.returning, v.sex, v.age, count(*)::int AS n FROM (
        SELECT DISTINCT ON (r.patient_id) lower(pt.sex) AS sex,
          COALESCE(date_part('year', age((r.signed_at + interval '6 hours')::date, pt.birth_date))::int, pt.age_years) AS age,
          EXISTS (SELECT 1 FROM prescriptions o WHERE o.patient_id = r.patient_id AND o.doctor_id = ${doctorId}
            AND o.status = ${PrescriptionStatus.SIGNED}::"PrescriptionStatus" AND o.signed_at < ${utc(p.from)}::timestamp) AS returning
        FROM prescriptions r JOIN patients pt ON pt.id = r.patient_id
        WHERE ${this.signedSql(doctorId, chamberId, p)}
        ORDER BY r.patient_id, r.signed_at DESC
      ) v GROUP BY 1, 2, 3`;
  }

  private counts(doctorId: string, chamberId: string | undefined, list: Period[]): Promise<Counts[]> {
    const chamber = (col: string) => (chamberId ? Prisma.sql`AND ${Prisma.raw(col)} = ${chamberId}` : Prisma.empty);
    const rows = Prisma.join(
      list.map((p, i) => Prisma.sql`(${i}::int, ${utc(p.from)}::timestamp, ${utc(addDays(p.to, 1))}::timestamp, ${p.from}::date, ${p.to}::date)`),
    );
    return this.prisma.$queryRaw<Counts[]>`
      SELECT rx.n AS "prescriptions", rx.p AS "patients", np.n AS "newPatients", ap.n AS "appointments"
      FROM (VALUES ${rows}) AS b(i, t0, t1, d0, d1)
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS n, count(DISTINCT r.patient_id)::int AS p FROM prescriptions r
        WHERE r.doctor_id = ${doctorId} AND r.status = ${PrescriptionStatus.SIGNED}::"PrescriptionStatus"
          AND r.signed_at >= b.t0 AND r.signed_at < b.t1 ${chamber("r.chamber_id")}
      ) rx
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS n FROM patients p
        WHERE p.owner_doctor_id = ${doctorId} AND p.created_at >= b.t0 AND p.created_at < b.t1 ${chamber("p.chamber_id")}
      ) np
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS n FROM appointments a
        WHERE a.doctor_id = ${doctorId} AND a.date BETWEEN b.d0 AND b.d1
          AND a.status <> 'cancelled' ${chamber("a.chamber_id")}
      ) ap
      ORDER BY b.i`;
  }
}

@Module({ controllers: [ReportsController] })
export class ReportsModule {}
