import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// 등록한 학생 다시 찾기(다른 기기·세션 만료). 학교·이름·생년월일·보호자 연락처가 모두 맞으면 학생 세션을 다시 연다.
// 무엇이 틀렸는지는 알려 주지 않는다(정보 추측 방지).
// ponytail: 시도 횟수 제한 없음(직원 로그인도 같음). 악용되면 IP별 제한이나 보호자 문자 인증을 붙인다.
const schema = z.object({
  schoolId: z.string().cuid("학교를 선택해주세요."),
  name: z.string().trim().min(1, "학생 이름을 입력해주세요."),
  birthDate: z.coerce.date({ errorMap: () => ({ message: "생년월일을 입력해주세요." }) }),
  guardianPhone: z.string().trim().min(1, "보호자 연락처를 입력해주세요."),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." }, { status: 400 });
  const { schoolId, name, birthDate, guardianPhone } = parsed.data;
  const student = await prisma.student.findFirst({ where: { schoolId, name, birthDate, guardianPhone: guardianPhone.replaceAll("-", "") }, select: { id: true, userId: true, orders: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true } } } });
  if (!student?.userId) return NextResponse.json({ message: "입력한 정보와 일치하는 학생이 없습니다. 등록할 때 쓴 정보를 다시 확인해주세요." }, { status: 404 });
  await createSession(student.userId, "customer");
  return NextResponse.json({ studentId: student.id, orderId: student.orders[0]?.id });
}
