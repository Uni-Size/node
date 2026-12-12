import { LockKeyhole } from "lucide-react";
import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { StudentRegistrationForm } from "@/components/student-registration-form";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { registrationOpen } from "@/lib/school-filter";

export const dynamic = "force-dynamic";

export default async function VisitPage() {
  // 측정 기간인 학교만 고를 수 있다(기간 미설정 학교는 항상)
  const schools = (await prisma.school.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id:true,name:true,year:true,fittingStartsAt:true,fittingEndsAt:true } })).filter((s) => registrationOpen(s)).map(({ id, name, year }) => ({ id, name, year }));
  // 개발 편의: 운영(production)이 아니면 등록 폼을 미리 채운다. 이름은 중복 등록(409)을 피하려고 매번 바꾼다.
  const devDefaults = process.env.NODE_ENV === "production" ? undefined : { name: `테스트${Math.floor(1000 + Math.random() * 9000)}`, gender: "남", schoolId: schools[0]?.id, guardianPhone: "010-0000-0000", heightCm: 160, weightKg: 50 };
  return <MobileShell backHref="/" title={<Brand small/>}><section className="px-7 py-8"><p className="text-12 font-bold text-primary-500">학생 등록</p><h1 className="mt-3 text-24 font-bold text-gray-900">측정할 학생 정보를<br/>입력해주세요.</h1><p className="mt-2 text-14 text-gray-500">필수 정보는 주문과 수령 확인에 사용됩니다.</p><StudentRegistrationForm schools={schools} devDefaults={devDefaults}/><Link href="/visit/lookup" className="block mt-5 text-center text-14 font-semibold text-primary-600">이미 등록했나요? 등록한 학생 다시 찾기</Link><p className="flex items-center justify-center gap-1.5 mt-8 text-11 text-gray-500"><LockKeyhole className="w-3.5 h-3.5"/> 개인정보는 주문 처리 목적으로만 사용됩니다.</p></section></MobileShell>;
}
