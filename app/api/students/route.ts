import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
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
  waistCm: z.preprocess((v) => v === "" ? undefined : v, z.coerce.number().min(30, "허리둘레는 30~200cm 사이로 입력해주세요.").max(200, "허리둘레는 30~200cm 사이로 입력해주세요.").optional()),
  weightKg: z.preprocess((v) => v === "" ? undefined : v, z.coerce.number({ message: "몸무게를 입력해주세요." }).int("몸무게는 정수(kg)로 입력해주세요.").min(15, "몸무게는 15~200kg 사이로 입력해주세요.").max(200, "몸무게는 15~200kg 사이로 입력해주세요.")),
}).refine((d) => !d.phone || d.phoneConsent, "학생 휴대폰 번호를 입력하려면 선택 동의에 체크해주세요.");

// 학부모 인증(SMS)을 마친 계정 아래에 학생을 등록한다. 보호자 연락처는 인증된 번호를 쓴다.
export async function POST(request: Request) {
  const user = await getCurrentUser("customer");
  if (!user?.phone || !user.consentedAt) return NextResponse.json({ message: "학부모 휴대폰 인증을 먼저 해주세요." }, { status: 401 });
  const guardianPhone = user.phone;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "입력값을 확인해주세요." }, { status: 400 });
  const data = parsed.data;
  const school = await prisma.school.findUnique({ where: { id: data.schoolId } });
  if (!school) return NextResponse.json({ message: "학교를 찾을 수 없습니다." }, { status: 404 });
  if (!registrationOpen(school)) return NextResponse.json({ message: "지금은 이 학교의 측정 기간이 아닙니다. 매장에 문의해주세요." }, { status: 409 });
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.student.findFirst({ where: { name: data.name, birthDate: data.birthDate, schoolId: data.schoolId } });
    if (existing) throw new Error("ALREADY_REGISTERED");
    const student = await tx.student.create({ data: { name:data.name,birthDate:data.birthDate,gender:data.gender,schoolId:data.schoolId,admissionYear:data.admissionYear,admissionGrade:data.admissionGrade,phone:data.phone?.replaceAll("-","")||null,guardianPhone,previousSchool:data.previousSchool||null,heightCm:data.heightCm,weightKg:data.weightKg,waistCm:data.waistCm,userId:user.id } });
    await tx.auditLog.create({ data: { userId:user.id,action:"STUDENT_REGISTERED",entityType:"Student",entityId:student.id,metadata:{ phoneConsent: !!student.phone } } });
    return student;
  }).catch((error) => { if (error instanceof Error && error.message === "ALREADY_REGISTERED") return null; throw error; });
  if (!result) return NextResponse.json({ message: "이미 등록된 학생입니다. 다른 학부모 번호로 등록했다면 그 번호로 인증해주세요." }, { status: 409 });
  return NextResponse.json({ studentId: result.id }, { status: 201 });
}
