import Link from "next/link";
import { Pagination, pageHref, paginate } from "@/components/pagination";
import { CheckCircle2, Package, ShoppingBag, Users } from "lucide-react";
import { logStaffView } from "@/lib/admin-api";
import { loadOrderReport } from "@/lib/order-report";
import { bySize, genderLabel, orderStatusLabel, statusVariant } from "@/lib/presentation";
import { loadSchoolFilter } from "@/lib/school-filter";
import { periodOf, periodQuery } from "@/lib/stock-report";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { Table, type Column } from "@/components/ui/Table";
import { SchoolFilter } from "@/components/school-filter";

export const dynamic = "force-dynamic";

// 화면에 그리는 주문 품목 줄 수. 전체는 엑셀 다운로드로(시즌 내내 쌓이면 수천 줄이 된다).

const tone = { blue: "bg-blue-050 text-blue-600", primary: "bg-primary-050 text-primary-500", green: "bg-green-050 text-green-600", yellow: "bg-yellow-050 text-yellow-600" };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
const time = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

type Params = { school?: string; period?: string; from?: string; to?: string; page?: string };

export default async function ReportPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const staff = await logStaffView("/admin/report", params);
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  const per = periodOf(params);
  const report = await loadOrderReport(school ? [school] : schools, per);
  const { total } = report;

  const query = (q: { per?: typeof per }) => `?${new URLSearchParams({ ...(schoolId && { school: schoolId }), ...periodQuery(q.per ?? per) })}`;
  const metrics = [
    { label: "주문", value: total.orders.toLocaleString("ko-KR"), unit: "건", note: "작성 중·취소 제외", Icon: ShoppingBag, tone: tone.primary },
    { label: "주문 학생", value: total.students.toLocaleString("ko-KR"), unit: "명", note: "주문한 학생 수", Icon: Users, tone: tone.blue },
    { label: "주문 수량", value: total.qty.toLocaleString("ko-KR"), unit: "개", note: `받아간 수량 ${total.received.toLocaleString("ko-KR")}개`, Icon: Package, tone: tone.yellow },
    { label: "학생 결제액", value: total.amount.toLocaleString("ko-KR"), unit: "원", note: "나라 지원분 제외", Icon: CheckCircle2, tone: tone.green },
  ];
  const maxDay = Math.max(1, ...report.byDay.map((d) => d.orders));

  const productColumns: Column<(typeof report.byProduct)[number]>[] = [
    { key: "name", header: "제품", render: (p) => <span className="whitespace-nowrap"><b className="font-semibold">{p.name}</b> <small className="text-11 text-gray-500">{p.category}</small></span> },
    { key: "qty", header: "수량", render: (p) => `${p.qty}개` },
    { key: "sizes", header: "사이즈별", render: (p) => (
      <span className="text-13 text-gray-700">{[...p.sizes].sort(([a], [b]) => bySize(a, b)).map(([size, n]) => `${size} × ${n}`).join(" · ")}</span>
    ) },
    { key: "amount", header: "학생 결제액", render: (p) => won(p.amount) },
  ];

  const { page, pages, slice } = paginate(params.page, report.rows.length);
  const rows = slice(report.rows);
  const rowColumns: Column<(typeof rows)[number]>[] = [
    { key: "date", header: "주문일", render: ({ order: o }) => <span className="whitespace-nowrap text-13 text-gray-600">{time(o.createdAt)}</span> },
    { key: "orderNumber", header: "주문번호", render: ({ order: o }) => <Link href={`/admin/orders/${o.id}`} className="font-semibold text-primary-600 hover:underline whitespace-nowrap">{o.orderNumber}</Link> },
    { key: "student", header: "학생", render: ({ order: { student: s } }) => (
      <div className="whitespace-nowrap">
        <b className="font-semibold">{s.name}</b> <small className="text-11 text-gray-500">{genderLabel[s.gender as keyof typeof genderLabel] ?? s.gender}{s.heightCm ? ` · ${s.heightCm}cm` : ""}{s.weightKg ? ` · ${s.weightKg}kg` : ""}</small>
        {!school && <small className="block text-11 text-gray-500">{s.school.name}</small>}
      </div>
    ) },
    { key: "product", header: "제품", render: ({ item: i }) => <span className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b></span> },
    { key: "qty", header: "수량", render: ({ item: i }) => <span className="whitespace-nowrap">{i.quantity}개{i.supportedQty > 0 && <small className="block text-11 text-gray-500">지원 {i.supportedQty}</small>}</span> },
    { key: "status", header: "상태", render: ({ order: o }) => <Badge size="small" variant={statusVariant(o.status)}>{orderStatusLabel[o.status]}</Badge> },
  ];

  const presetBtn = (active: boolean) => `px-3 py-1.5 rounded-lg border text-13 ${active ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200"}`;
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">주문 리포트</h1>
          <p className="mt-1 text-13 text-gray-500">어떤 학생이 어떤 제품을 몇 개 주문했는지와 그 합계입니다. 작성 중인 주문은 빼고, 취소는 목록에만 남깁니다.</p>
        </div>
        <div className="flex items-center gap-3">
          <SchoolFilter schools={schools} value={schoolId} />
          {/* 학생 개인정보 전체를 내려받으니 최고 관리자만. 다운로드마다 접속기록을 남긴다. */}
          {staff.role === "ADMIN" && <a href={`/admin/report/export${query({})}`} className={buttonClass("outline", "small")} download>엑셀 다운로드</a>}
        </div>
      </header>

      {/* 집계 기간: 예약 현황과 같은 기준(기본은 학교마다 측정 기간) */}
      <section className="flex flex-wrap items-center gap-2 mt-6 p-3 bg-white border border-gray-200 rounded-xl" aria-label="집계 기간">
        <span className="text-13 font-semibold text-gray-700 mr-1">집계 기간</span>
        <Link href={query({ per: { mode: "fitting" } })} aria-current={per.mode === "fitting" ? "page" : undefined} className={presetBtn(per.mode === "fitting")}>측정 기간</Link>
        <Link href={query({ per: { mode: "all" } })} aria-current={per.mode === "all" ? "page" : undefined} className={presetBtn(per.mode === "all")}>전체 기간</Link>
        <form className="flex flex-wrap items-center gap-1.5 text-13" action="/admin/report">
          {schoolId && <input type="hidden" name="school" value={schoolId} />}
          <input type="hidden" name="period" value="custom" />
          <input type="date" name="from" defaultValue={per.mode === "custom" ? per.from : ""} aria-label="주문일 시작" className={`h-8 px-2 border rounded-lg ${per.mode === "custom" ? "border-gray-900" : "border-gray-200"}`} />
          ~
          <input type="date" name="to" defaultValue={per.mode === "custom" ? per.to : ""} aria-label="주문일 끝" className={`h-8 px-2 border rounded-lg ${per.mode === "custom" ? "border-gray-900" : "border-gray-200"}`} />
          <button type="submit" className={presetBtn(per.mode === "custom")}>직접 설정</button>
        </form>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 my-7">
        {metrics.map(({ label, value, unit, note, Icon, tone }) => (
          <article key={label} className="relative p-5 bg-white border border-gray-200 rounded-xl">
            <span className={`absolute top-4.5 right-4.5 grid place-items-center w-9.5 h-9.5 rounded-lg ${tone}`}><Icon className="w-4.5 h-4.5" /></span>
            <p className="text-13 text-gray-500">{label}</p>
            <h2 className="mt-3.5 mb-2 text-32 font-bold text-gray-900">{value} <small className="text-12 font-medium text-gray-500">{unit}</small></h2>
            <span className="text-12 text-gray-500">{note}</span>
          </article>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)] mb-7">
        {/* 일자별 주문 수: 막대 높이 = 그날 주문 수(가장 많은 날 기준) */}
        <div className="p-5 bg-white border border-gray-200 rounded-xl">
          <h2 className="text-16 font-semibold text-gray-900">일자별 주문</h2>
          <p className="mt-1 text-12 text-gray-500">주문일(한국 시간) 기준 주문 건수입니다. 막대에 올리면 수량·결제액이 보여요.</p>
          {report.byDay.length === 0 ? <p className="py-12 text-center text-14 text-gray-500">기간 안에 주문이 없습니다.</p> : (
            <div className="flex items-end gap-1.5 h-48 mt-5 overflow-x-auto">
              {report.byDay.map((d) => (
                <div key={d.day} className="flex flex-col items-center justify-end h-full min-w-9 flex-1" title={`${d.day} · 주문 ${d.orders}건 · 수량 ${d.qty}개 · ${won(d.amount)}`}>
                  <span className="text-11 font-semibold text-gray-700">{d.orders}</span>
                  <span className="w-full max-w-10 mt-1 rounded-t bg-primary-500" style={{ height: `${(d.orders / maxDay) * 75}%` }} />
                  <span className="mt-1.5 text-11 text-gray-500 whitespace-nowrap">{md(d.day)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 bg-white border border-gray-200 rounded-xl self-start">
          <h2 className="text-16 font-semibold text-gray-900">상태별 주문</h2>
          <p className="mt-1 text-12 text-gray-500">취소를 포함한 건수입니다.</p>
          <ul className="mt-4">
            {report.byStatus.map(({ status, count }) => (
              <li key={status} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-b-0">
                <Badge size="small" variant={statusVariant(status)}>{orderStatusLabel[status]}</Badge>
                <b className="text-15 text-gray-900">{count}건</b>
              </li>
            ))}
            {report.byStatus.length === 0 && <li className="py-6 text-center text-14 text-gray-500">주문이 없습니다.</li>}
          </ul>
        </div>
      </section>

      <section className="mb-7">
        <div className="mb-3">
          <h2 className="text-16 font-semibold text-gray-900">제품별 주문 수량</h2>
          <p className="mt-1 text-12 text-gray-500">수량이 많은 제품 순입니다. 학교별 예약·발주 수량은 <Link href={`/admin/stock${query({})}`} className="font-semibold text-primary-600 hover:underline">예약 현황</Link>에서 볼 수 있어요.</p>
        </div>
        <Table columns={productColumns} data={report.byProduct} getRowKey={(p) => `${p.category}|${p.name}`} emptyMessage="주문된 제품이 없습니다." />
      </section>

      <section id="rows" className="scroll-mt-4">
        <div className="mb-3">
          <h2 className="text-16 font-semibold text-gray-900">주문 품목</h2>
          <p className="mt-1 text-12 text-gray-500">
            품목 한 줄씩, 최신 주문이 위입니다. 전체 {report.rows.length.toLocaleString("ko-KR")}줄{pages > 1 && ` · ${page}/${pages} 페이지`}
          </p>
        </div>
        <Table columns={rowColumns} data={rows} getRowKey={({ item }) => item.id} emptyMessage="주문이 없습니다." />
        <Pagination page={page} pages={pages} href={(n) => `${pageHref("/admin/report", params)(n)}#rows`} />
      </section>
    </>
  );
}
