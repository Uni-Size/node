import { NextResponse } from "next/server";
import { MAX_ATTEMPTS, PHONE_RE, PHONE_VERIFY_SKIP, codeHash, createSession, normalizePhone, sameHash } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { consentConfirmText } from "@/lib/privacy";
import { sendSms } from "@/lib/sms";

const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });

// 인증번호 확인 → 그 번호의 학부모 계정으로 로그인(없으면 만든다). 한 번호 계정 아래 학생이 여러 명일 수 있다.
// 로컬 개발(NODE_ENV≠production)에서는 인증번호 없이 번호만으로 들어간다(PHONE_VERIFY_SKIP). 배포 이미지는 항상 production이라 해당 없음.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const phone = normalizePhone(body?.phone);
  const code = String(body?.code ?? "").trim();
  if (!PHONE_RE.test(phone)) return fail("휴대폰 번호 형식을 확인해주세요. (예: 010-1234-5678)");
  if (!PHONE_VERIFY_SKIP && !/^\d{6}$/.test(code)) return fail("인증번호 6자리를 입력해주세요.");
  if (body?.agreed !== true) return fail("개인정보 수집·이용 및 법정대리인 동의에 체크해주세요.");

  if (!PHONE_VERIFY_SKIP) {
    const row = await prisma.phoneVerification.findFirst({ where: { phone }, orderBy: { createdAt: "desc" } });
    if (!row || row.expiresAt <= new Date()) return fail("인증번호가 만료되었습니다. 다시 받아주세요.");
    // 시도 횟수를 먼저 올린다(조건부) — 동시에 여러 번 찔러도 MAX_ATTEMPTS번까지만 비교한다.
    const { count } = await prisma.phoneVerification.updateMany({ where: { id: row.id, attempts: { lt: MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
    if (count === 0) return fail("입력 횟수를 넘었습니다. 인증번호를 다시 받아주세요.", 429);
    if (!sameHash(row.codeHash, codeHash(phone, code))) return fail("인증번호가 맞지 않습니다.");
  }

  await prisma.phoneVerification.deleteMany({ where: { phone } });
  const user = await prisma.user.upsert({ where: { phone }, update: {}, create: { phone, name: "보호자", role: "CUSTOMER" } });
  if (user.role !== "CUSTOMER") return fail("이 번호로는 학부모 인증을 할 수 없습니다. 매장에 문의해주세요.", 403);
  // 첫 동의만 기록하고, 확인 사실을 법정대리인 휴대폰 문자로 알린다(시행령 제17조의2 제1항 제1호).
  // 문자 실패로 로그인을 막지는 않고, 보냈는지를 감사 로그에 남긴다.
  let consent: { noticeSent: boolean } | undefined;
  if (!user.consentedAt) {
    await prisma.user.update({ where: { id: user.id }, data: { consentedAt: new Date() } });
    consent = { noticeSent: await sendSms(phone, consentConfirmText).then(() => true, (e) => { console.error("[consent-notice]", e); return false; }) };
  }
  await createSession(user.id, "customer");
  await prisma.auditLog.create({ data: { userId: user.id, action: "GUARDIAN_VERIFIED", entityType: "User", entityId: user.id, metadata: consent && { consent: true, ...consent } } });
  return NextResponse.json({ ok: true });
}
