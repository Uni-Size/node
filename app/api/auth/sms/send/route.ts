import { NextResponse } from "next/server";
import { CODE_TTL_MS, PHONE_RE, codeHash, newCode, normalizePhone } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendSms } from "@/lib/sms";

const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });

// 학부모 휴대폰으로 인증번호 6자리를 보낸다. 같은 번호는 1분에 한 번, 1시간에 5번까지(문자 요금 폭탄 방지).
// ponytail: 번호별 제한만 있다. 여러 번호로 돌려 보내는 공격까지 막으려면 IP별 제한을 더한다.
export async function POST(request: Request) {
  const phone = normalizePhone((await request.json().catch(() => null))?.phone);
  if (!PHONE_RE.test(phone)) return fail("휴대폰 번호 형식을 확인해주세요. (예: 010-1234-5678)");
  const now = Date.now();
  const recent = await prisma.phoneVerification.findMany({ where: { phone, createdAt: { gte: new Date(now - 60 * 60 * 1000) } }, select: { createdAt: true }, orderBy: { createdAt: "desc" } });
  if (recent[0] && now - recent[0].createdAt.getTime() < 60 * 1000) return fail("인증번호는 1분 뒤에 다시 받을 수 있습니다.", 429);
  if (recent.length >= 5) return fail("인증번호 요청이 너무 많습니다. 1시간 뒤 다시 시도해주세요.", 429);

  const code = newCode();
  const row = await prisma.phoneVerification.create({ data: { phone, codeHash: codeHash(phone, code), expiresAt: new Date(now + CODE_TTL_MS) } });
  try {
    await sendSms(phone, `[유니사이즈] 인증번호 ${code} (3분 안에 입력해주세요)`);
  } catch (error) {
    console.error(error);
    await prisma.phoneVerification.delete({ where: { id: row.id } }); // 못 보냈으면 재요청 제한에 걸리지 않게
    return fail("인증번호를 보내지 못했습니다. 잠시 후 다시 시도해주세요.", 502);
  }
  return NextResponse.json({ ok: true });
}
