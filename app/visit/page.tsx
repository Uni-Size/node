import Link from "next/link";
import { ChevronDown, LockKeyhole } from "lucide-react";
import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { PhoneVerifyForm } from "@/components/phone-verify-form";
import { StudentRegistrationForm } from "@/components/student-registration-form";
import { getCurrentUser, PHONE_VERIFY_SKIP } from "@/lib/auth";
import { orderStatusLabel } from "@/lib/presentation";
import { prisma } from "@/lib/prisma";
import { registrationOpen } from "@/lib/school-filter";

export const dynamic = "force-dynamic";

const tel = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
const privacy = <p className="flex items-center justify-center gap-1.5 mt-8 text-11 text-gray-500"><LockKeyhole className="w-3.5 h-3.5"/> 개인정보는 주문 처리 목적으로만 사용됩니다. <Link href="/privacy" className="underline">개인정보 처리방침</Link></p>;

// 1) 학부모 휴대폰 인증 → 2) 이 번호로 등록된 학생 목록(형제·자매 여러 명) + 학생 추가
export default async function VisitPage() {
  const user = await getCurrentUser("customer");
  // 인증 전 계정(예전 방식으로 학생마다 만들어진 계정)이나 동의 전 계정은 다시 인증·동의받는다.
  if (!user?.phone || !user.consentedAt) return <MobileShell backHref="/" title={<Brand small/>}><section className="px-7 py-8"><p className="text-12 font-bold text-primary-500">학부모 인증</p><h1 className="mt-3 text-24 font-bold text-gray-900">학부모 휴대폰 번호로<br/>인증해주세요.</h1><p className="mt-2 text-14 text-gray-500">같은 번호로 형제·자매 학생을 함께 관리할 수 있어요.</p><PhoneVerifyForm skipCode={PHONE_VERIFY_SKIP}/>{privacy}</section></MobileShell>;

  const [students, allSchools] = await Promise.all([
    prisma.student.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, include: { school: { select: { name: true } }, orders: { orderBy: { createdAt: "desc" }, select: { id: true, orderNumber: true, status: true } } } }),
    prisma.school.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id:true,name:true,year:true,fittingStartsAt:true,fittingEndsAt:true } }),
  ]);
  // 학교는 전부 보여주고, 측정 기간이 아닌 학교는 고르면 안내 모달을 띄운다(등록 자체는 /api/students가 막음)
  const day = (d: Date | null) => d?.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric", timeZone: "UTC" }) ?? "";
  const schools = allSchools.map((s) => ({ id: s.id, name: s.name, year: s.year, open: registrationOpen(s), period: s.fittingStartsAt || s.fittingEndsAt ? `${day(s.fittingStartsAt)} ~ ${day(s.fittingEndsAt)}` : "" }));
  // 개발 편의: 운영(production)이 아니면 등록 폼을 미리 채운다. 이름은 중복 등록(409)을 피하려고 매번 바꾼다.
  const devDefaults = process.env.NODE_ENV === "production" ? undefined : { name: `테스트${Math.floor(1000 + Math.random() * 9000)}`, gender: "남", schoolId: schools.find((s) => s.open)?.id, heightCm: 160, weightKg: 50 };
  return (
    <MobileShell backHref="/" title={<Brand small/>}>
      <section className="px-7 py-8">
        <div className="flex items-center justify-between">
          <p className="text-12 font-bold text-primary-500">학부모 {tel(user.phone)}</p>
          <form action="/api/auth/customer-logout" method="post"><button className="text-12 text-gray-500 underline">다른 번호로 인증</button></form>
        </div>
        {students.length > 0 && (
          <>
            <h1 className="mt-3 text-24 font-bold text-gray-900">우리 학생</h1>
            <ul className="mt-5 flex flex-col gap-3">
              {students.map((s) => (
                <li key={s.id} className="p-4 rounded-xl border border-gray-200">
                  <div className="flex items-center justify-between gap-3">
                    <p><b className="text-16 text-gray-900">{s.name}</b> <small className="text-12 text-gray-500">{s.school.name}</small></p>
                    {(() => {
                      // 진행 중 주문이 있으면 그 주문에서 사이즈 교환·추가 구입, 없으면(처음이거나 수령 완료 후) 새 주문
                      const active = s.orders.find((o) => o.status !== "CANCELLED" && o.status !== "RECEIVED");
                      return <Link href={active ? `/order/${active.id}` : `/order/new?studentId=${s.id}`} className="shrink-0 px-3 py-1.5 rounded-md bg-primary-900 text-white text-12 font-semibold">{active ? "교환·추가 구입" : s.orders.length ? "추가 주문" : "사이즈 선택"}</Link>;
                    })()}
                  </div>
                  {s.orders.length > 0 && (
                    <ul className="mt-3 flex flex-col gap-1.5 text-13">
                      {s.orders.map((o) => <li key={o.id}><Link href={`/order/${o.id}`} className="flex justify-between text-gray-700 hover:underline"><span>{o.orderNumber}</span><span className="text-gray-500">{orderStatusLabel[o.status]}</span></Link></li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {students.length > 0 ? (
          <details className="group mt-8 rounded-xl border border-gray-200 px-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-16 font-semibold text-gray-900 [&::-webkit-details-marker]:hidden">
              학생 추가
              <ChevronDown aria-hidden="true" className="size-4 text-gray-500 group-open:rotate-180" />
            </summary>
            <div className="pb-4">
              <p className="text-14 text-gray-500">필수 정보는 주문과 수령 확인에 사용됩니다.</p>
              <StudentRegistrationForm schools={schools} devDefaults={devDefaults}/>
            </div>
          </details>
        ) : (
          <>
            <h1 className="mt-3 text-24 font-bold text-gray-900">측정할 학생 정보를<br/>입력해주세요.</h1>
            <p className="mt-2 text-14 text-gray-500">필수 정보는 주문과 수령 확인에 사용됩니다.</p>
            <StudentRegistrationForm schools={schools} devDefaults={devDefaults}/>
          </>
        )}
        {privacy}
      </section>
    </MobileShell>
  );
}
