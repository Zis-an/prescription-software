/**
 * One-shot: enable Ayesha ↔ Square pharma bind for local demo (no full seed).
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
    sponsorEnabled: true,
    sponsorEyebrow: "Partner product",
    sponsorTitle: "Seclo 20 mg",
    sponsorCaption: "Square Pharmaceuticals — paid chamber placement",
    sponsorImageUrl: "/sponsor-demo.svg",
    sponsorLinkUrl: "",
    sponsorTargetMode: "selected",
    sponsorDoctorIds: ayesha ? [ayesha.id] : cur.sponsorDoctorIds || [],
    sponsorCompany: "Square",
    bannerMessage: "Dec 31 demo: Ayesha↔Square bind; Imran unbound.",
  };
  await prisma.orgSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: next },
    update: { value: next },
  });
  console.log("pharma bind ok", {
    doctorIds: next.sponsorDoctorIds,
    company: next.sponsorCompany,
    title: next.sponsorTitle,
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
