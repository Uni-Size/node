import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, verifyPassword } from "@/lib/auth";
import { clientIp } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

const schema = z.object({ loginId: z.string().trim().min(1).max(64), password: z.string().min(8).max(128) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "아이디와 비밀번호를 확인해주세요." }, { status: 400 });
  const user = await prisma.user.findUnique({ where: { loginId: parsed.data.loginId } });
  if (!user || (user.role !== "ADMIN" && user.role !== "STAFF") || !verifyPassword(parsed.data.password, user.passwordHash)) {
    // 실패도 접속기록으로 남긴다(무차별 대입 확인용). 없는 계정이면 입력한 아이디를 대상으로 적는다.
    await prisma.auditLog.create({ data: { userId: user?.id, action: "SIGN_IN_FAILED", entityType: "User", entityId: user?.id ?? parsed.data.loginId, metadata: { ip: await clientIp() } } });
    return NextResponse.json({ message: "로그인 정보가 올바르지 않습니다." }, { status: 401 });
  }
  await createSession(user.id, "staff");
  await prisma.auditLog.create({ data: { userId: user.id, action: "SIGNED_IN", entityType: "User", entityId: user.id, metadata: { ip: await clientIp() } } });
  return NextResponse.json({ ok: true });
}
