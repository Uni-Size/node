import { logStaffView } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { loadSchoolFilter } from "@/lib/school-filter";
import { Table, type Column } from "@/components/ui/Table";
import { GenderBadge } from "@/components/ui/Badge";
import { ModalForm } from "@/components/api-form";
import { AutoRefresh } from "@/components/auto-refresh";
import { SchoolFilter } from "@/components/school-filter";
import { visibleTo } from "@/lib/orders";
import { byProduct, seasonLabel, uniformSeasons } from "@/lib/presentation";
import { recommendedSku } from "@/lib/size-chart";

export const dynamic = "force-dynamic";

const time = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const tel = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");

// 입장 승인: 사이트에서 등록을 마친 학생(입장 대기). 스태프가 승인하면 학생 화면이 사이즈 선택으로 바뀐다. 먼저 온 순서.
export default async function AdmissionPage({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const params = await searchParams;
  await logStaffView("/admin/admission", params);
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  const waiting = await prisma.student.findMany({
    where: { admittedAt: null, ...(schoolId && { schoolId }) }, orderBy: { createdAt: "asc" },
    include: {
      school: {
        select: {
          name: true,
          products: {
            select: {
              gender: true,
              product: {
                select: {
                  id: true, name: true, itemType: true, category: true,
                  skus: { select: { id: true, size: true } },
                  pattern: { select: { part: true, season: true, sizes: { orderBy: { sortOrder: "asc" } } } },
                },
              },
            },
          },
        },
      },
    },
  });

  type Student = (typeof waiting)[number];
  const fittingSizes = (student: Student) => {
    const products = student.school.products
      .filter(({ gender }) => visibleTo(gender, student.gender))
      .map(({ product }) => product)
      .sort(byProduct);
    if (!products.length) return <span className="text-12 text-gray-500">준비할 등록 품목이 없습니다.</span>;

    return (
      <div className="overflow-hidden rounded-lg border border-gray-200">
        <table className="w-full text-13">
          <thead className="text-12 text-gray-600">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">품목</th>
              <th scope="col" className="w-24 whitespace-nowrap px-3 py-2 text-right">추천 사이즈</th>
            </tr>
          </thead>
          {uniformSeasons.map((season) => {
            const items = products.filter(({ pattern }) => pattern.season === season);
            if (!items.length) return null;
            return (
              <tbody key={season}>
                <tr className="border-t border-gray-200 bg-gray-050">
                  <th scope="rowgroup" colSpan={2} className="px-3 py-1.5 text-left font-semibold text-gray-700">{seasonLabel[season]}</th>
                </tr>
                {items.map((product) => {
                  const skuId = recommendedSku(product.skus, product.pattern.sizes, student.heightCm, student.weightKg);
                  const size = product.skus.find((sku) => sku.id === skuId)?.size;
                  return (
                    <tr key={product.id} className="border-t border-gray-100">
                      <th scope="row" className="px-3 py-2 text-left font-normal [overflow-wrap:anywhere]">{product.name}</th>
                      <td className={`whitespace-nowrap px-3 py-2 text-right tabular-nums ${size ? "font-bold text-primary-700" : "text-12 text-gray-500"}`}>
                        {size ?? "사이즈 확인"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
    );
  };

  const columns: Column<Student>[] = [
    { key: "name", header: "학생", render: (s) => <b className="whitespace-nowrap font-semibold">{s.name}</b> },
    { key: "gender", header: "성별", render: (s) => <GenderBadge gender={s.gender} /> },
    { key: "school", header: "학교", render: (s) => <span className="whitespace-nowrap">{s.school.name}</span> },
    { key: "body", header: "키·몸무게", render: (s) => <span className="whitespace-nowrap">{s.heightCm ?? "-"}cm · {s.weightKg ?? "-"}kg</span> },
    { key: "phone", header: "보호자", render: (s) => tel(s.guardianPhone) },
    { key: "at", header: "등록", render: (s) => <span className="whitespace-nowrap text-12 text-gray-500">{time(s.createdAt)}</span> },
    {
      key: "action", header: "시착 준비", render: (s) => (
        <div className="flex justify-center">
          <ModalForm trigger="추천 사이즈 확인" title={`${s.name} 학생 시착복 준비`} url={`/api/students/${s.id}/admit`} submitLabel="입장 승인">
            <p className="flex flex-wrap items-center gap-2 text-13 text-gray-600"><GenderBadge gender={s.gender} /> {s.school.name} · {s.heightCm ?? "-"}cm · {s.weightKg ?? "-"}kg</p>
            {fittingSizes(s)}
            <p className="text-13 text-gray-600">시착복을 준비한 뒤 입장을 승인하세요.</p>
          </ModalForm>
        </div>
      ),
    },
  ];

  return (
    <>
      <AutoRefresh seconds={10} />
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">입장 승인{school && <small className="ml-2 text-14 font-medium text-gray-500">{school.name}</small>}</h1>
        <p className="mt-1 text-13 text-gray-500">추천 사이즈를 보고 시착복을 준비한 뒤 입장을 승인하세요. 승인하면 학생 화면에서 사이즈를 고를 수 있습니다.</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-7 mb-3">
        <h2 className="text-16 font-semibold text-gray-900">입장 대기 <span className="text-primary-600">{waiting.length}</span></h2>
        <SchoolFilter schools={schools} value={schoolId} />
      </div>
      <Table columns={columns} data={waiting} getRowKey={(s) => s.id} emptyMessage="입장을 기다리는 학생이 없습니다." />
    </>
  );
}
