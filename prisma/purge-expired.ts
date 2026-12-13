import { PrismaClient } from "@prisma/client";
import { RETENTION_YEARS as YEARS } from "../lib/privacy";
const db = new PrismaClient();

// 보유기간(lib/privacy.ts RETENTION_YEARS)이 지난 개인정보 파기. 시즌 종료 후 1년에 한 번 돌린다.
//   npm run purge            지울 대상 개수만 보여 준다(기본)
//   npm run purge -- --apply 실제로 지우고, 파기 기록(DATA_PURGED)을 감사 로그에 남긴다
// 기준: 학생 등록·주문·결제·수령 중 마지막 활동이 보유기간보다 오래된 학생과 그 주문 전체.
// ponytail: cron 없이 수동 실행. 1년 1회 작업이라 스케줄러를 둘 이유가 없다.

async function main() {
  const apply = process.argv.includes("--apply");
  const now = new Date();
  const cutoff = new Date(now); cutoff.setFullYear(cutoff.getFullYear() - YEARS);
  const recent = { gte: cutoff };

  const students = await db.student.findMany({
    where: {
      createdAt: { lt: cutoff }, updatedAt: { lt: cutoff },
      orders: { none: { OR: [{ createdAt: recent }, { updatedAt: recent }, { receivedAt: recent }, { payments: { some: { paidAt: recent } } }, { receipts: { some: { createdAt: recent } } }] } },
    },
    select: { id: true, userId: true },
  });
  const studentIds = students.map((s) => s.id);
  const orderIds = (await db.order.findMany({ where: { studentId: { in: studentIds } }, select: { id: true } })).map((o) => o.id);
  const byOrder = { orderId: { in: orderIds } };
  // 학생이 모두 지워지는 오래된 학부모 계정도 지운다(세션은 FK cascade로 같이 지워진다).
  const guardians = { role: "CUSTOMER" as const, createdAt: { lt: cutoff }, students: { every: { id: { in: studentIds } } } };
  const audits = { createdAt: { lt: cutoff } }; // 접속기록 1년 보관 의무를 넘긴, 보유기간 지난 기록
  const sessions = { expiresAt: { lt: now } };
  const codes = { expiresAt: { lt: now } };

  const counts = {
    students: studentIds.length, orders: orderIds.length,
    guardians: await db.user.count({ where: guardians }),
    auditLogs: await db.auditLog.count({ where: audits }),
    expiredSessions: await db.session.count({ where: sessions }),
    expiredCodes: await db.phoneVerification.count({ where: codes }),
  };
  console.log(`기준일 ${cutoff.toISOString().slice(0, 10)} 이전`, counts);
  if (!apply) return console.log("확인만 했습니다. 지우려면 --apply");

  await db.$transaction([
    db.messageLog.deleteMany({ where: byOrder }),
    db.receipt.deleteMany({ where: byOrder }),
    db.payment.deleteMany({ where: byOrder }),
    db.orderItem.deleteMany({ where: byOrder }),
    db.order.deleteMany({ where: { id: { in: orderIds } } }),
    db.student.deleteMany({ where: { id: { in: studentIds } } }),
    db.user.deleteMany({ where: { ...guardians, students: { none: {} } } }),
    db.auditLog.deleteMany({ where: audits }),
    db.session.deleteMany({ where: sessions }),
    db.phoneVerification.deleteMany({ where: codes }),
    db.auditLog.create({ data: { action: "DATA_PURGED", entityType: "Retention", entityId: cutoff.toISOString().slice(0, 10), metadata: counts } }),
  ]);
  console.log("파기 완료, 감사 로그에 DATA_PURGED로 기록했습니다.");
}

main().finally(() => db.$disconnect());
