import { Brand } from "@/components/brand";
import { MobileShell } from "@/components/mobile-shell";
import { StudentLookupForm } from "@/components/student-lookup-form";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// 측정 기간이 지나도 주문 현황은 볼 수 있어야 하므로 모든 학교를 보여 준다.
export default async function LookupPage() {
  const schools = await prisma.school.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id: true, name: true, year: true } });
  return (
    <MobileShell backHref="/visit" title={<Brand small />}>
      <section className="px-7 py-8">
        <p className="text-12 font-bold text-primary-500">학생 다시 찾기</p>
        <h1 className="mt-3 text-24 font-bold text-gray-900">등록할 때 입력한<br />정보를 적어주세요.</h1>
        <p className="mt-2 text-14 text-gray-500">다른 기기로 들어왔거나 화면이 닫혀도 주문을 이어서 볼 수 있어요.</p>
        <StudentLookupForm schools={schools} />
      </section>
    </MobileShell>
  );
}
