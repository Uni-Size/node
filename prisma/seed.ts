import { PrismaClient, Role } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
const db = new PrismaClient();

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

// 관리자 계정만 만든다. 운영 배포 때마다 실행되므로 데모 데이터는 넣지 않는다.
async function main() {
  const adminEmail = process.env.ADMIN_EMAIL ?? "admin@unisize.local";
  const adminPassword = process.env.ADMIN_PASSWORD ?? "change-this-before-production";
  await db.user.upsert({
    where: { email: adminEmail },
    update: { passwordHash: hashPassword(adminPassword), role: Role.ADMIN },
    create: { name: "관리자", email: adminEmail, passwordHash: hashPassword(adminPassword), role: Role.ADMIN },
  });
  console.log(`Seeded admin ${adminEmail}`);
}
main().finally(() => db.$disconnect());
