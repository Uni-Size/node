import Link from "next/link";
import { Pagination, pageHref, paginate } from "@/components/pagination";
import { Copy, School as SchoolIcon } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Input } from "@/components/ui/Input";
import { buttonClass } from "@/components/ui/Button";
import { ApiForm, DeleteButton, ModalForm } from "@/components/api-form";
import { RouteDialog } from "@/components/route-dialog";
import { staffPage } from "@/lib/auth";

export const dynamic = "force-dynamic";

const day = (d: Date | null) => (d ? d.toLocaleDateString("ko-KR") : "-");
// <input type="date"> 값. 날짜는 "YYYY-MM-DD" → UTC 자정으로 저장되므로 ISO 앞 10자리가 그대로 맞다.
const dateValue = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
const th = "px-4 py-3 text-13 font-semibold text-gray-700 border-b border-gray-200 whitespace-nowrap";
const td = "px-4 py-3 text-14 text-gray-900 border-b border-gray-100";

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ edit?: string; copy?: string; page?: string }> }) {
  await staffPage();
  const { edit, copy, page: rawPage } = await searchParams;
  const schools = await prisma.school.findMany({
    orderBy: [{ name: "asc" }, { year: "desc" }],
    include: { _count: { select: { students: true, products: true } }, products: { select: { product: { select: { pattern: { select: { season: true } } } } } } },
  });
  const editing = schools.find((s) => s.id === edit);
  const source = schools.find((s) => s.id === copy); // 복제 원본(입학 연도)
  // 학교(이름) 아래에 그 학교가 받는 입학 연도들. DB에는 학교+입학 연도마다 한 행이다.
  // 페이지는 학교(이름) 단위로 나눈다: 한 학교의 입학 연도들이 두 페이지로 갈라지지 않게
  const allGroups = [...Map.groupBy(schools, (s) => s.name)];
  const { page, pages, slice } = paginate(rawPage, allGroups.length);
  const groups = slice(allGroups);
  const BASE = "/admin/catalog/schools";
  // 수정·복제 창을 열고 닫아도 보던 페이지에 머문다
  const link = (extra: Record<string, string> = {}) => pageHref(BASE, extra)(page);
  const here = link();
  // 복제는 측정 기간을 가져오지 않으므로 dates는 수정할 때만 넘긴다
  const fields = (school?: (typeof schools)[number], year = new Date().getFullYear() + 1, dates?: (typeof schools)[number]) => (
    <>
      <Input name="name" label="학교 이름" size="sm" defaultValue={school?.name} required fullWidth />
      <Input name="year" label="입학 연도" type="number" size="sm" defaultValue={year} required fullWidth />
      <div className="grid grid-cols-2 gap-3">
        <Input name="fittingStartsAt" label="측정 시작일" type="date" size="sm" defaultValue={dateValue(dates?.fittingStartsAt)} fullWidth />
        <Input name="fittingEndsAt" label="측정 종료일" type="date" size="sm" defaultValue={dateValue(dates?.fittingEndsAt)} fullWidth />
      </div>
    </>
  );

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">학교 관리</h1>
          <p className="mt-1 text-13 text-gray-500">학교마다 입학 연도별로 판매 품목·가격·지원 수량을 따로 관리합니다. 입학 연도를 누르면 판매 품목을 관리하고, 학교 줄의 복제 버튼은 가장 최근 연도 설정으로 새 입학 연도를 만듭니다.</p>
        </div>
        <ModalForm trigger="학교 추가" url="/api/schools" title="학교 추가" submitLabel="추가">{fields()}</ModalForm>
      </header>
      <section className="mt-7">
        <div className="overflow-x-auto bg-white rounded-xl border border-gray-200">
          <table className="w-full border-collapse">
            <thead className="bg-gray-100">
              <tr><th className={th}>학교 · 입학 연도</th><th className={th}>측정 기간</th><th className={th}>취급 품목</th><th className={th}>학생</th><th className={th}>관리</th></tr>
            </thead>
            {groups.map(([name, years]) => (
              <tbody key={name}>
                <tr className="bg-gray-050">
                  <td colSpan={4} className={`${td} border-gray-200`}>
                    <span className="flex items-center gap-2">
                      <SchoolIcon className="w-4 h-4 text-gray-500" />
                      <b>{name}</b>
                      <span className="text-12 text-gray-500">입학 연도 {years.length}개</span>
                    </span>
                  </td>
                  <td className={`${td} border-gray-200`}>
                    <Link href={link({ copy: years[0].id })} scroll={false} aria-haspopup="dialog" className={`${buttonClass("outline", "small")} inline-flex items-center gap-1 whitespace-nowrap`}>
                      <Copy className="w-3.5 h-3.5" /> {years[0].year + 1} 복제
                    </Link>
                  </td>
                </tr>
                {years.map((s, i) => (
                  <tr key={s.id} className={`hover:bg-gray-050 ${s.id === edit || s.id === copy ? "bg-primary-050" : ""}`}>
                    <td className={td}>
                      {/* 트리 가지: 학교 아래 입학 연도임을 보여 준다 */}
                      <span className="flex items-center gap-2 pl-2">
                        <span aria-hidden className="text-gray-300 font-mono">{i === years.length - 1 ? "└" : "├"}</span>
                        <Link href={`/admin/catalog/schools/${s.id}`} className="font-semibold text-primary-600 hover:underline">{s.year}학년도 입학</Link>
                      </span>
                    </td>
                    <td className={`${td} text-13 text-gray-600`}>{day(s.fittingStartsAt)} ~ {day(s.fittingEndsAt)}</td>
                    <td className={`${td} whitespace-nowrap`}>동복 {s.products.filter((sp) => sp.product.pattern.season === "WINTER").length} · 하복 {s.products.filter((sp) => sp.product.pattern.season === "SUMMER").length}</td>
                    <td className={td}>{s._count.students}명</td>
                    <td className={td}>
                      <div className="flex items-start gap-3">
                        <Link href={link({ edit: s.id })} scroll={false} aria-haspopup="dialog" className="text-12 text-primary-600 hover:underline">수정</Link>
                        <DeleteButton url={`/api/schools/${s.id}`} confirmText={`'${s.name} ${s.year}학년도 입학'을(를) 삭제할까요?`} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
            {schools.length === 0 && <tbody><tr><td colSpan={5} className="p-12 text-center text-14 text-gray-500">등록된 학교가 없습니다.</td></tr></tbody>}
          </table>
        </div>
        <Pagination page={page} pages={pages} href={pageHref(BASE, {})} />
      </section>
      {(editing || source) && (
        <RouteDialog title={editing ? "학교 수정" : "학교 복제"} closeHref={here}>
          <ApiForm
            key={editing?.id ?? `copy-${source?.id}`}
            url={editing ? `/api/schools/${editing.id}` : "/api/schools"}
            method={editing ? "PATCH" : "POST"}
            title={editing ? "학교 수정" : "학교 복제"}
            submitLabel={editing ? "저장" : "복제"}
            cancelHref={here}
            redirectTo={here}
          >
            {source && !editing && (
              <div className="p-3 rounded-lg bg-primary-050 text-13 text-gray-700">
                <p className="flex items-center gap-1.5 font-semibold text-primary-700"><Copy className="w-4 h-4" /> {source.name} {source.year}학년도 입학에서 복제</p>
                <p className="mt-1 text-12 text-gray-600">판매 품목 {source._count.products}개의 가격·지원 수량·대상 성별·교체 수령 설정을 함께 복사합니다. 측정 기간과 학생은 복사하지 않습니다.</p>
                <input type="hidden" name="copyFrom" value={source.id} />
              </div>
            )}
            {editing ? fields(editing, editing.year, editing) : fields(source, source!.year + 1)}
          </ApiForm>
        </RouteDialog>
      )}
    </>
  );
}
