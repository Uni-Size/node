import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";

export const dynamic = "force-dynamic";

const day = (d: Date | null) => (d ? d.toLocaleDateString("ko-KR") : "-");
// <input type="date"> 값. 날짜는 "YYYY-MM-DD" → UTC 자정으로 저장되므로 ISO 앞 10자리가 그대로 맞다.
const dateValue = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const schools = await prisma.school.findMany({
    orderBy: [{ year: "desc" }, { name: "asc" }],
    include: { _count: { select: { students: true, products: true } } },
  });
  const editing = schools.find((s) => s.id === edit);

  const columns: Column<(typeof schools)[number]>[] = [
    { key: "name", header: "학교", render: (s) => <Link href={`/admin/catalog/schools/${s.id}`} className="font-semibold text-primary-600 hover:underline">{s.name}</Link> },
    { key: "year", header: "입학 연도", render: (s) => s.year },
    { key: "fitting", header: "측정 기간", render: (s) => `${day(s.fittingStartsAt)} ~ ${day(s.fittingEndsAt)}` },
    { key: "products", header: "취급 품목", align: "right", render: (s) => `${s._count.products}개` },
    { key: "students", header: "학생", align: "right", render: (s) => `${s._count.students}명` },
    {
      key: "action", header: "관리", render: (s) => (
        <div className="flex items-start gap-3">
          <Link href={`/admin/catalog/schools?edit=${s.id}`} className="text-12 text-primary-600 hover:underline">수정</Link>
          <DeleteButton url={`/api/schools/${s.id}`} confirmText={`'${s.name}'을(를) 삭제할까요?`} />
        </div>
      ),
    },
  ];

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">학교 관리</h1>
        <p className="mt-1 text-13 text-gray-500">학생 등록 화면에서 선택할 수 있는 학교 목록입니다. 학교 이름을 누르면 취급 품목과 가격을 관리합니다.</p>
      </header>
      <section className="grid gap-4 mt-7 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <Table columns={columns} data={schools} getRowKey={(s) => s.id} emptyMessage="등록된 학교가 없습니다." />
        {/* key: 수정 대상이 바뀌면 폼을 새로 그려 defaultValue를 다시 채운다 */}
        <div className="self-start">
          <ApiForm
            key={editing?.id ?? "new"}
            url={editing ? `/api/schools/${editing.id}` : "/api/schools"}
            method={editing ? "PATCH" : "POST"}
            title={editing ? "학교 수정" : "학교 추가"}
            submitLabel={editing ? "저장" : "추가"}
            cancelHref={editing && "/admin/catalog/schools"}
            redirectTo={editing && "/admin/catalog/schools"}
          >
            <Input name="name" label="학교 이름" size="sm" defaultValue={editing?.name} required fullWidth />
            <Input name="year" label="입학 연도" type="number" size="sm" defaultValue={editing?.year ?? new Date().getFullYear() + 1} required fullWidth />
            <div className="grid grid-cols-2 gap-3">
              <Input name="fittingStartsAt" label="측정 시작일" type="date" size="sm" defaultValue={dateValue(editing?.fittingStartsAt)} fullWidth />
              <Input name="fittingEndsAt" label="측정 종료일" type="date" size="sm" defaultValue={dateValue(editing?.fittingEndsAt)} fullWidth />
            </div>
          </ApiForm>
        </div>
      </section>
    </>
  );
}
