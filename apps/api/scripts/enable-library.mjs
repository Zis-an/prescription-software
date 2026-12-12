import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const KEY = "org.controls.v1";

async function main() {
  const row = await prisma.orgSetting.findUnique({ where: { key: KEY } });
  const current =
    row && typeof row.value === "object" && row.value !== null
      ? { ...(row.value) }
      : {};
  const next = {
    ...current,
    libraryEnabled: true,
    anatomy3dEnabled: true,
    helperEnabled: current.helperEnabled ?? true,
  };
  await prisma.orgSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: next },
    update: { value: next },
  });
  console.log("libraryEnabled ->", next.libraryEnabled);
  console.log("anatomy3dEnabled ->", next.anatomy3dEnabled);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
