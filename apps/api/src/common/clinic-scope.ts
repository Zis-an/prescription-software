import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { Prisma, Role, SubscriptionStatus, type User } from "@prisma/client";
import { ensurePlanCatalog } from "../billing/plan-catalog";
import { FREE_PLAN_ID, inviteCode } from "../billing/plan-features";
import type { PrismaService } from "../prisma/prisma.service";

/** Super Admin, or a platform ADMIN with no clinic, may cross clinics. */
export function isPlatformOperator(user: User): boolean {
  return user.role === Role.SUPER_ADMIN || (user.role === Role.ADMIN && !user.clinicId);
}

/** Chambers that belong to a clinic through assigned staff. */
export function clinicChamberWhere(clinicId: string): Prisma.ChamberWhereInput {
  return { users: { some: { user: { clinicId } } } };
}

/** Clinics already linked to these chambers through assigned staff. */
export async function clinicIdsForChambers(
  prisma: PrismaService,
  chamberIds: string[],
): Promise<string[]> {
  if (!chamberIds.length) return [];
  const links = await prisma.userChamber.findMany({
    where: {
      chamberId: { in: chamberIds },
      user: { clinicId: { not: null } },
    },
    select: { user: { select: { clinicId: true } } },
  });
  return [...new Set(links.map((link) => link.user.clinicId).filter((id): id is string => !!id))];
}

/**
 * The one clinic already linked to these chambers. Null when none of the
 * chambers has a clinic account yet, or when they belong to more than one clinic.
 */
export async function clinicIdForChambers(
  prisma: PrismaService,
  chamberIds: string[],
): Promise<string | null> {
  const clinicIds = await clinicIdsForChambers(prisma, chamberIds);
  return clinicIds.length === 1 ? clinicIds[0] : null;
}

/** Reject chambers that already belong to two clinics. */
export async function assertChambersShareOneClinic(
  prisma: PrismaService,
  chamberIds: string[],
): Promise<string | null> {
  const clinicIds = await clinicIdsForChambers(prisma, chamberIds);
  if (clinicIds.length > 1) {
    throw new BadRequestException("Those chambers belong to more than one clinic");
  }
  return clinicIds[0] ?? null;
}

/**
 * A doctor or assistant with no clinic cannot sign in. When their chambers
 * are not on a clinic yet, open one on the Free plan so the account can log in.
 */
export async function openClinicForStaff(
  prisma: PrismaService,
  user: { id: string; fullName: string; phone?: string | null },
): Promise<string> {
  await ensurePlanCatalog(prisma);
  return prisma.$transaction(async (tx) => {
    // Two logins at once must not open two clinics for one person or one chamber. Rare, so one lock is enough.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('clinic-open', 0))`;
    const current = await tx.user.findUnique({ where: { id: user.id }, select: { clinicId: true } });
    if (current?.clinicId) return current.clinicId;
    const joined = await clinicIdForUserChambers(tx as PrismaService, user.id);
    if (joined) {
      await tx.user.update({ where: { id: user.id }, data: { clinicId: joined } });
      return joined;
    }
    let code = "";
    for (let i = 0; i < 8; i += 1) {
      code = inviteCode();
      const clash = await tx.clinic.findUnique({ where: { inviteCode: code } });
      if (!clash) break;
      code = "";
    }
    if (!code) throw new BadRequestException("Could not allocate a unique clinic invite code — try again");
    const clinic = await tx.clinic.create({
      data: {
        name: `${user.fullName.trim() || "Clinic"}'s clinic`,
        phone: user.phone?.trim() || null,
        inviteCode: code,
        ownerUserId: user.id,
      },
    });
    await tx.user.update({ where: { id: user.id }, data: { clinicId: clinic.id } });
    await tx.subscription.create({
      data: {
        clinicId: clinic.id,
        planId: FREE_PLAN_ID,
        status: SubscriptionStatus.ACTIVE,
        currentPeriodStart: new Date(),
        activatedAt: new Date(),
        paymentNote: "Free plan",
      },
    });
    return clinic.id;
  });
}

/** Doctors and assistants created without a clinic cannot sign in. Fill it from their chambers. */
export async function clinicIdForUserChambers(
  prisma: PrismaService,
  userId: string,
): Promise<string | null> {
  const links = await prisma.userChamber.findMany({
    where: { userId },
    select: { chamberId: true },
  });
  return clinicIdForChambers(
    prisma,
    links.map((link) => link.chamberId),
  );
}

/** Persist a missing clinic on a doctor or assistant so the next login can succeed. */
export async function attachMissingClinic<
  T extends { id: string; role: Role; clinicId: string | null; fullName: string; phone?: string | null },
>(prisma: PrismaService, user: T): Promise<T> {
  if (user.clinicId || (user.role !== Role.DOCTOR && user.role !== Role.ASSISTANT)) return user;
  const links = await prisma.userChamber.findMany({
    where: { userId: user.id },
    select: { chamberId: true },
  });
  const clinicIds = await clinicIdsForChambers(
    prisma,
    links.map((link) => link.chamberId),
  );
  if (clinicIds.length > 1) return user;
  const clinicId = clinicIds[0] ?? (await openClinicForStaff(prisma, user));
  if (clinicIds[0]) {
    await prisma.user.update({ where: { id: user.id }, data: { clinicId } });
  }
  return { ...user, clinicId };
}

/**
 * Chamber access: platform operators see all; clinic ADMIN is limited to their
 * clinic; doctors and assistants must be assigned.
 */
export async function assertChamberAccess(
  prisma: PrismaService,
  user: User,
  chamberId: string,
): Promise<void> {
  if (isPlatformOperator(user)) return;
  if (user.role === Role.ADMIN && user.clinicId) {
    const chamber = await prisma.chamber.findFirst({
      where: { id: chamberId, ...clinicChamberWhere(user.clinicId) },
      select: { id: true },
    });
    if (!chamber) throw new ForbiddenException("Chamber is outside your clinic");
    return;
  }
  const link = await prisma.userChamber.findUnique({
    where: { userId_chamberId: { userId: user.id, chamberId } },
  });
  if (!link) throw new ForbiddenException("You are not assigned to this chamber");
}
