import { NextResponse } from "next/server";
import { z } from "zod";
import { PHONE_RE, getCurrentUser, normalizePhone, requireStaff } from "@/lib/auth";
import { consentConfirmText } from "@/lib/privacy";
import { sendSms } from "@/lib/sms";
import { prisma } from "@/lib/prisma";
import { registrationOpen } from "@/lib/school-filter";

const phone = /^01[016789]-?\d{3,4}-?\d{4}$/;
const schema = z.object({
  name: z.string().trim().min(2, "학생 이름은 2자 이상 입력해주세요.").max(30, "학생 이름은 30자까지 입력할 수 있습니다."),
  birthDate: z.coerce.date({ errorMap: () => ({ message: "생년월일을 입력해주세요." }) }).refine((d) => d < new Date(), "생년월일이 오늘 이후일 수 없습니다."),
  gender: z.enum(["남", "여", "기타"], { message: "성별을 선택해주세요." }), schoolId: z.string().cuid("입학 학교를 선택해주세요."),
  admissionYear: z.coerce.number({ message: "입학 연도는 숫자로 입력해주세요." }).int("입학 연도는 정수로 입력해주세요.").min(2020, "입학 연도는 2020~2100 사이로 입력해주세요.").max(2100, "입학 연도는 2020~2100 사이로 입력해주세요."),
  admissionGrade: z.coerce.number({ message: "입학 학년은 숫자로 입력해주세요." }).int("입학 학년은 정수로 입력해주세요.").min(1, "입학 학년은 1~3 사이로 입력해주세요.").max(3, "입학 학년은 1~3 사이로 입력해주세요."),
  phone: z.string().trim().regex(phone, "학생 휴대폰 번호 형식을 확인해주세요. (예: 010-1234-5678)").optional().or(z.literal("")),
  phoneConsent: z.literal("on").optional(), // 학생 휴대폰(선택 항목) 수집 동의 체크박스
  previousSchool: z.string().trim().max(50, "출신 학교는 50자까지 입력할 수 있습니다.").optional(),
  // 빈칸("")은 Number("")=0으로 바뀌어 범위 오류로 보이므로, 먼저 undefined로 바꿔 "입력해주세요"가 나오게 한다
  heightCm: z.preprocess((v) => v === "" ? undefined : v, z.coerce.number({ message: "키를 입력해주세요." }).int("키는 정수(cm)로 입력해주세요.").min(80, "키는 80~220cm 사이로 입력해주세요.").max(220, "키는 80~220cm 사이로 입력해주세요.")),
  weightKg: z.preprocess((v) => v === "" ? undefined : v, z.coerce.number({ message: "몸무게를 입력해주세요." }).int("몸무게는 정수(kg)로 입력해주세요.").min(15, "몸무게는 15~200kg 사이로 입력해주세요.").max(200, "몸무게는 15~200kg 사이로 입력해주세요.")),
}).refine((d) => !d.phone || d.phoneConsent, "학생 휴대폰 번호를 입력하려면 선택 동의에 체크해주세요.");

const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });

// 학부모 인증(SMS)을 마친 계정 아래에 학생을 등록한다. 보호자 연락처는 인증된 번호를 쓴다.
// 어드민 직접 등록: guardianPhone을 보내면 스태프 로그인으로 그 번호의 보호자 계정 아래에 등록한다(없으면 만든다).
// 동의 기록이 없는 보호자는 스태프가 동의를 확인(guardianConsent)해야 하고, 손님 인증 때처럼 확인 문자를 보낸다.
// 스태프가 등록한 학생은 바로 입장 승인 상태이고, 측정 기간이 아니어도 등록할 수 있다(매장 문의 처리).
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const byStaff = typeof body?.guardianPhone === "string";
  const staff = byStaff ? await requireStaff() : null;
  if (byStaff && !staff) return fail("권한이 없습니다.", 401);
  const customer = byStaff ? null : await getCurrentUser("customer");
  if (!byStaff && (!customer?.phone || !customer.consentedAt)) return fail("학부모 휴대폰 인증을 먼저 해주세요.", 401);
  const parsed = schema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "입력값을 확인해주세요.");
  const data = parsed.data;
  const guardianPhone = byStaff ? normalizePhone(body.guardianPhone) : customer!.phone!;
  if (!PHONE_RE.test(guardianPhone)) return fail("보호자 휴대폰 번호 형식을 확인해주세요. (예: 010-1234-5678)");
  const school = await prisma.school.findUnique({ where: { id: data.schoolId } });
  if (!school) return fail("학교를 찾을 수 없습니다.", 404);
  if (!byStaff && !registrationOpen(school)) return fail("지금은 이 학교의 측정 기간이 아닙니다. 매장에 문의해주세요.", 409);
  const guardian = customer ?? await prisma.user.upsert({ where: { phone: guardianPhone }, update: {}, create: { phone: guardianPhone, name: "보호자", role: "CUSTOMER" } });
  if (guardian.role !== "CUSTOMER") return fail("이 번호는 보호자 번호로 쓸 수 없습니다.", 403);
  const needsConsent = byStaff && !guardian.consentedAt;
  if (needsConsent && body.guardianConsent !== "on") return fail("보호자의 개인정보 수집·이용(법정대리인) 동의를 확인하고 체크해주세요.");
  const actorId = staff?.id ?? guardian.id;
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.student.findFirst({ where: { name: data.name, birthDate: data.birthDate, schoolId: data.schoolId } });
    if (existing) throw new Error("ALREADY_REGISTERED");
    const student = await tx.student.create({ data: { name:data.name,birthDate:data.birthDate,gender:data.gender,schoolId:data.schoolId,admissionYear:data.admissionYear,admissionGrade:data.admissionGrade,phone:data.phone?.replaceAll("-","")||null,guardianPhone,previousSchool:data.previousSchool||null,heightCm:data.heightCm,weightKg:data.weightKg,userId:guardian.id,...(byStaff&&{admittedAt:new Date()}) } });
    await tx.auditLog.create({ data: { userId:actorId,action:"STUDENT_REGISTERED",entityType:"Student",entityId:student.id,metadata:{ phoneConsent: !!student.phone, ...(byStaff&&{ byStaff: true }) } } });
    if (needsConsent) await tx.user.update({ where: { id: guardian.id }, data: { consentedAt: new Date() } });
    return student;
  }).catch((error) => { if (error instanceof Error && error.message === "ALREADY_REGISTERED") return null; throw error; });
  if (!result) return fail(byStaff ? "이미 등록된 학생입니다. 학생 관리에서 찾아주세요." : "이미 등록된 학생입니다. 다른 학부모 번호로 등록했다면 그 번호로 인증해주세요.", 409);
  // 스태프가 확인한 동의도 법정대리인 휴대폰으로 확인 문자를 보낸다(시행령 제17조의2 제1항 제1호). 실패해도 등록은 유지하고 감사 로그에 남긴다.
  if (needsConsent) {
    const noticeSent = await sendSms(guardianPhone, consentConfirmText).then(() => true, (e) => { console.error("[consent-notice]", e); return false; });
    await prisma.auditLog.create({ data: { userId: actorId, action: "GUARDIAN_CONSENT_BY_STAFF", entityType: "User", entityId: guardian.id, metadata: { consent: true, noticeSent } } });
  }
  return NextResponse.json({ studentId: result.id }, { status: 201 });
}
