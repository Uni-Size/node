import { PrismaClient, Role } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
const db = new PrismaClient();

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL ?? "admin@unisize.local";
  const adminPassword = process.env.ADMIN_PASSWORD ?? "change-this-before-production";
  const admin = await db.user.upsert({
    where: { email: adminEmail },
    update: { passwordHash: hashPassword(adminPassword), role: Role.ADMIN },
    create: { name: "관리자", email: adminEmail, passwordHash: hashPassword(adminPassword), role: Role.ADMIN },
  });
  const school = await db.school.upsert({ where: { name_year: { name: "서울중학교", year: 2027 } }, update: {}, create: { name: "서울중학교", year: 2027 } });
  const student = await db.student.findFirst({ where: { name: "김민준", schoolId: school.id } })
    ?? await db.student.create({ data: { name: "김민준", birthDate: new Date("2014-05-12"), gender: "남", admissionYear: 2027, admissionGrade: 1, guardianPhone: "010-1234-5678", schoolId: school.id } });
  const patternFor = (part: "TOP" | "BOTTOM") => {
    const key = { name: "기본", gender: "UNISEX", season: "WINTER", part } as const;
    return db.pattern.upsert({ where: { name_gender_season_part: key }, update: {}, create: key });
  };
  const patterns = { TOP: await patternFor("TOP"), BOTTOM: await patternFor("BOTTOM") };
  const skus = [];
  for (const [name, size, stock, part] of [["동복 재킷", "100", 5, "TOP"], ["동복 셔츠", "95", 12, "TOP"], ["동복 바지", "76", 2, "BOTTOM"]] as const) {
    const code = `SEOUL-${name}-${size}`;
    const existingSku = await db.sku.findUnique({ where: { code }, include: { product: true } });
    // 기존 시드 품목도 상의·하의 패턴으로 다시 연결한다(패턴 상의/하의 구분 이전 데이터 보정).
    const product = existingSku
      ? await db.product.update({ where: { id: existingSku.productId }, data: { patternId: patterns[part].id } })
      : await db.product.create({ data: { category: "학생복", itemType: name.split(" ")[1], patternId: patterns[part].id, name } });
    const sku = existingSku ?? await db.sku.create({ data: { productId: product.id, code, size } });
    await db.inventory.upsert({ where: { skuId: sku.id }, update: {}, create: { skuId: sku.id, onHand: stock } });
    await db.schoolProduct.upsert({ where: { schoolId_productId: { schoolId: school.id, productId: product.id } }, update: {}, create: { schoolId: school.id, productId: product.id, price: 70000, isRequired: true } });
    skus.push(sku);
  }
  const order = await db.order.upsert({
    where: { orderNumber: "UN-20261104-001" },
    update: {},
    create: { orderNumber: "UN-20261104-001", studentId: student.id, status: "PREPARING", approvedAt: new Date() },
  });
  for (const [index, sku] of skus.entries()) {
    const key = { orderId: order.id, skuId: sku.id, fulfillment: "PICKUP" as const };
    // 배정(ALLOCATED) 품목은 재고 예약도 함께 잡는다. 시드는 배포마다 돌므로 처음 만들 때만 예약한다(두 번 잡지 않기).
    if (await db.orderItem.findUnique({ where: { orderId_skuId_fulfillment: key } })) continue;
    await db.$transaction([
      db.orderItem.create({
        data: {
          ...key, quantity: 1, unitPrice: 70000,
          allocation: "ALLOCATED",
          alteration: index === 2 ? "IN_PROGRESS" : "NOT_REQUIRED",
          preparedQty: index === 1 ? 1 : 0,
        },
      }),
      db.inventory.update({ where: { skuId: sku.id }, data: { reserved: { increment: 1 }, version: { increment: 1 } } }),
    ]);
  }
  await db.auditLog.create({ data: { userId: admin.id, action: "SEED_CREATED", entityType: "School", entityId: school.id } });
  console.log(`Seeded ${student.name}`);
}
main().finally(() => db.$disconnect());
