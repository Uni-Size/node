import { NextResponse } from "next/server";
import { MAX_ATTEMPTS, PHONE_RE, codeHash, createSession, normalizePhone, sameHash } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });

// 인증번호 확인 → 그 번호의 학부모 계정으로 로그인(없으면 만든다). 한 번호 계정 아래 학생이 여러 명일 수 있다.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const phone = normalizePhone(body?.phone);
  const code = String(body?.code ?? "").trim();
  if (!PHONE_RE.test(phone) || !/^\d{6}$/.test(code)) return fail("인증번호 6자리를 입력해주세요.");

  const row = await prisma.phoneVerification.findFirst({ where: { phone }, orderBy: { createdAt: "desc" } });
  if (!row || row.expiresAt <= new Date()) return fail("인증번호가 만료되었습니다. 다시 받아주세요.");
  // 시도 횟수를 먼저 올린다(조건부) — 동시에 여러 번 찔러도 MAX_ATTEMPTS번까지만 비교한다.
  const { count } = await prisma.phoneVerification.updateMany({ where: { id: row.id, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
  if (count === 0) return fail("입력 횟수를 넘었습니다. 인증번호를 다시 받아주세요.", 429);
  if (!sameHash(row.codeHash, codeHash(phone, code))) return fail("인증번호가 맞지 않습니다.");

  await prisma.phoneVerification.deleteMany({ where: { phone } });
  const user = await prisma.user.upsert({ where: { phone }, update: {}, create: { phone, name: "보호자", role: "CUSTOMER" } });
  if (user.role !== "CUSTOMER") return fail("이 번호로는 학부모 인증을 할 수 없습니다. 매장에 문의해주세요.", 403);
  await createSession(user.id, "customer");
  await prisma.auditLog.create({ data: { userId: user.id, action: "GUARDIAN_VERIFIED", entityType: "User", entityId: user.id } });
  return NextResponse.json({ ok: true });
}
