/**
 * One-shot: Ayesha ↔ product search bind (spotlight left alone).
 * Default demo product: Amodis / Amlodipine / Square.
 * Run from apps/api: node scripts/patch-pharma-bind.mjs
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const KEY = "org.controls.v1";

async function main() {
  const ayesha = await prisma.user.findFirst({
    where: { phone: "+8801711000000", role: "DOCTOR" },
  });
  const row = await prisma.orgSetting.findUnique({ where: { key: KEY } });
  const cur =
    row && typeof row.value === "object" && row.value !== null
      ? { ...row.value }
      : {};
  const next = {
    ...cur,
    libraryEnabled: true,
    anatomy3dEnabled: true,
    pharmaBindEnabled: true,
    pharmaBindBrand: "Amodis",
    pharmaBindGeneric: "Amlodipine",
    pharmaBindCompany: "Square",
    pharmaBindTargetMode: "selected",
    pharmaBindDoctorIds: ayesha ? [ayesha.id] : cur.pharmaBindDoctorIds || [],
    // Do not put bind notes in bannerMessage — doctor panels show it clinic-wide.
    bannerMessage: "",
  };
  await prisma.orgSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: next },
    update: { value: next },
  });
  console.log("pharma bind ok", {
    doctorIds: next.pharmaBindDoctorIds,
    brand: next.pharmaBindBrand,
    generic: next.pharmaBindGeneric,
    company: next.pharmaBindCompany,
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
