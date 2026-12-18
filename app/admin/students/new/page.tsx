import { logStaffView } from "@/lib/admin-api";
import { BackLink } from "@/components/back-link";
import { StudentRegistrationForm } from "@/components/student-registration-form";
import { PHONE_RE, normalizePhone } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const tel = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");

// 어드민 학생 직접 등록. ?phone=: 입장 승인의 '정보 입력 중' 보호자에서 들어오면 인증된 번호를 채워 둔다.
// 학생 정보 입력 중인 내용은 손님 브라우저에만 있어 서버에 없다(채울 수 있는 건 보호자 번호와 이미 등록된 학생뿐).
export default async function NewStudentPage({ searchParams }: { searchParams: Promise<{ phone?: string }> }) {
  const params = await searchParams;
  await logStaffView("/admin/students/new", params);
  const phone = normalizePhone(params.phone);
  const [guardian, allSchools] = await Promise.all([
    PHONE_RE.test(phone) ? prisma.user.findUnique({ where: { phone }, select: { role: true, consentedAt: true, students: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, school: { select: { name: true } } } } } }) : null,
    prisma.school.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id: true, name: true, year: true } }),
  ]);
  const known = guardian?.role === "CUSTOMER" ? guardian : null;
  // 스태프는 측정 기간이 아닌 학교도 등록할 수 있다
  const schools = allSchools.map((s) => ({ ...s, open: true, period: "" }));
  return (
    <>
      <header>
        <h1 className="flex items-center gap-2 text-20 sm:text-24 font-bold text-gray-900"><BackLink href="/admin/admission" label="입장 승인" back />학생 직접 등록</h1>
        <p className="mt-1 text-13 text-gray-500">학생 정보를 입력하면 바로 입장 승인 상태로 등록되고, 이어서 구입할 사이즈를 입력합니다.</p>
      </header>
      <section className="mt-7 max-w-xl p-6 bg-white border border-gray-200 rounded-xl">
        {known && (
          <div className="mb-2 rounded-lg bg-gray-050 p-4 text-13 text-gray-700">
            <p><b>{tel(phone)}</b> 보호자{known.consentedAt ? "는 휴대폰 인증·동의를 마쳤습니다." : "는 아직 동의 기록이 없습니다."}</p>
            {known.students.length > 0 && <p className="mt-1 text-gray-500">이미 등록된 학생: {known.students.map((s) => `${s.name}(${s.school.name})`).join(", ")}</p>}
          </div>
        )}
        <StudentRegistrationForm schools={schools} staff={{ guardianPhone: known ? phone : undefined, guardianConsented: !!known?.consentedAt }} />
      </section>
    </>
  );
}
