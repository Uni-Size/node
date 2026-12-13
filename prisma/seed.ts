import { PrismaClient, Role } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
const db = new PrismaClient();

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

// 관리자 계정은 항상, 데모 데이터는 APP_ENV=development일 때만 넣는다.
// 운영 배포는 매번 시드를 돌리므로 데모 데이터가 들어가면 안 된다.
async function main() {
  // ADMIN_EMAIL에 이메일이 들어 있어도 @ 앞부분을 아이디로 쓴다(admin@unisize.local → admin).
  const adminId = (process.env.ADMIN_EMAIL ?? "admin").split("@")[0];
  const adminPassword = process.env.ADMIN_PASSWORD ?? "change-this-before-production";
  const admin = await db.user.upsert({
    where: { loginId: adminId },
    update: { passwordHash: hashPassword(adminPassword), role: Role.ADMIN },
    create: { name: "관리자", loginId: adminId, passwordHash: hashPassword(adminPassword), role: Role.ADMIN },
  });
  console.log(`Seeded admin ${adminId}`);
  if (process.env.APP_ENV !== "development") return;

  const school = await db.school.upsert({ where: { name_year: { name: "서울중학교", year: 2027 } }, update: {}, create: { name: "서울중학교", year: 2027 } });
  const patternFor = (part: "TOP" | "BOTTOM") => {
    const key = { name: "기본", gender: "UNISEX", season: "WINTER", part } as const;
    return db.pattern.upsert({ where: { name_gender_season_part: key }, update: {}, create: key });
  };
  const patterns = { TOP: await patternFor("TOP"), BOTTOM: await patternFor("BOTTOM") };
  for (const [name, size, part] of [["동복 재킷", "100", "TOP"], ["동복 셔츠", "95", "TOP"], ["동복 바지", "76", "BOTTOM"]] as const) {
    const code = `SEOUL-${name}-${size}`;
    const existingSku = await db.sku.findUnique({ where: { code }, include: { product: true } });
    // 기존 시드 품목도 상의·하의 패턴으로 다시 연결한다(패턴 상의/하의 구분 이전 데이터 보정).
    const product = existingSku
      ? await db.product.update({ where: { id: existingSku.productId }, data: { patternId: patterns[part].id } })
      : await db.product.create({ data: { category: "학생복", itemType: name.split(" ")[1], patternId: patterns[part].id, name } });
    const sku = existingSku ?? await db.sku.create({ data: { productId: product.id, code, size } });
    await db.schoolProduct.upsert({ where: { schoolId_productId: { schoolId: school.id, productId: product.id } }, update: {}, create: { schoolId: school.id, productId: product.id, price: 70000, supportedQty: 1 } });
  }
  await db.auditLog.create({ data: { userId: admin.id, action: "SEED_CREATED", entityType: "School", entityId: school.id } });
  console.log(`Seeded demo ${school.name}`);
}
main().finally(() => db.$disconnect());
