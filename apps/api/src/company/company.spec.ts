import { test } from "node:test";
import assert from "node:assert/strict";
import type { Prisma, User } from "@prisma/client";
import type { PrismaService } from "../prisma/prisma.service";
import { CompanyController, CompanyService, dueCallsWhere } from "./company.module";

const sales = { id: "s1", role: "SALES", companyManager: false } as User;

function desk(row: Record<string, unknown>) {
  const seen: { count?: Prisma.CompanyDoctorWhereInput; update?: Record<string, unknown> } = {};
  const prisma = {
    $transaction: (ops: unknown[]) => Promise.all(ops),
    companyDoctor: {
      groupBy: async () => [],
      count: async ({ where }: { where: Prisma.CompanyDoctorWhereInput }) => ((seen.count = where), 0),
      findFirst: async () => ({ id: "d1", status: "TRIAL", trialStartedAt: new Date(0), confirmedAt: null, churnReason: null, ...row }),
      update: async ({ data }: { data: Record<string, unknown> }) => ((seen.update = data), data),
    },
    companyTicket: { count: async () => 0 },
    companyCall: { create: async ({ data }: { data: unknown }) => data },
  } as unknown as PrismaService;
  return { seen, api: new CompanyController(prisma, new CompanyService(prisma)) };
}

test("a sales user's due calls stay within their own leads", async () => {
  const { seen, api } = desk({});
  await api.summary({ user: sales });
  assert.deepEqual((seen.count!.AND as unknown[])[0], { OR: [{ ownerId: "s1" }, { ownerId: null }] });
});

test("trial calls fall on days 2, 7 and 12", () => {
  const now = new Date("2026-12-30T06:00:00Z");
  const or = (dueCallsWhere({}, now).AND as Prisma.CompanyDoctorWhereInput[])[1].OR!;
  const due = (day: number) =>
    or.some((c) => {
      const r = c.trialStartedAt as { gt: Date; lte: Date } | undefined;
      const started = now.getTime() - (day - 1) * 86_400_000 - 1000;
      return !!r && started > +r.gt && started <= +r.lte;
    });
  assert.deepEqual([1, 2, 3, 7, 8, 12, 13].filter(due), [2, 7, 12]);
});

test("a logged call follows the same rules as an edit", async () => {
  const { seen, api } = desk({});
  await assert.rejects(api.addCall({ user: sales }, "d1", { result: "Reached", status: "CHURNED" }), /churn reason/);
  await assert.rejects(api.addCall({ user: sales }, "d1", { result: "Reached", followUpAt: "soon" }), /not valid/);
  await api.addCall({ user: sales }, "d1", { result: "Reached", status: "TRIAL" });
  assert.equal(seen.update!.trialStartedAt, undefined);
  await api.addCall({ user: sales }, "d1", { result: "Reached", status: "CONFIRMED" });
  assert.ok(seen.update!.confirmedAt instanceof Date);
  await assert.rejects(api.updateDoctor({ user: sales }, "d1", { status: "CHURNED", churnReason: "  " }), /churn reason/);
});
