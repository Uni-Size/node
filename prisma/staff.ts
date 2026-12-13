import { PrismaClient, Role } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
const db = new PrismaClient();

// 직원별 관리자 계정(누가 무엇을 봤는지 접속기록에 남기려면 계정을 공유하면 안 된다).
//   npm run staff -- add <이메일> <이름> [STAFF|ADMIN]   임시 비밀번호를 만들어 한 번만 보여 준다
//   npm run staff -- remove <이메일>                     퇴사·알바 종료: 로그인 막고 세션 끊기(기록 보존 위해 계정은 남김)
//   npm run staff -- list
// 운영: docker compose -f docker-compose.prod.yml run --rm migrate npm run staff -- ...
// ponytail: 관리 화면 없이 스크립트. 직원이 자주 바뀌면 어드민 화면으로.
function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

async function main() {
  const [cmd, email, name, role = "STAFF"] = process.argv.slice(2);
  if (cmd === "list") {
    const staff = await db.user.findMany({ where: { role: { in: [Role.ADMIN, Role.STAFF] } }, orderBy: { createdAt: "asc" } });
    for (const u of staff) console.log(`${u.email}\t${u.name}\t${u.role}\t${u.passwordHash ? "사용 중" : "회수됨"}`);
  } else if (cmd === "add" && email && name && (role === "STAFF" || role === "ADMIN")) {
    const password = randomBytes(9).toString("base64url");
    await db.user.upsert({ where: { email }, update: { name, role, passwordHash: hashPassword(password) }, create: { email, name, role, passwordHash: hashPassword(password) } });
    console.log(`${email} (${role}) 임시 비밀번호: ${password}\n직원에게 직접 전달하세요. 다시 볼 수 없습니다.`);
  } else if (cmd === "remove" && email) {
    const user = await db.user.update({ where: { email }, data: { passwordHash: null } });
    const { count } = await db.session.deleteMany({ where: { userId: user.id } });
    await db.auditLog.create({ data: { action: "STAFF_REVOKED", entityType: "User", entityId: user.id } });
    console.log(`${email} 로그인 회수, 세션 ${count}개 종료`);
  } else {
    console.log("사용법: npm run staff -- add <이메일> <이름> [STAFF|ADMIN] | remove <이메일> | list");
    process.exitCode = 1;
  }
}

main().finally(() => db.$disconnect());
