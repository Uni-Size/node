import { logStaffView } from "@/lib/admin-api";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { selectClass } from "@/lib/presentation";
import { Table, type Column } from "@/components/ui/Table";
import { Badge, GenderBadge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Pagination, pageHref, pageOf } from "@/components/pagination";
import { activeStudentFilters, DELIVERY_FILTERS, RECEIVE_STATUSES, STUDENT_GENDERS, STUDENT_STATUSES, studentSearchWhere, type StudentSearch } from "@/lib/student-search";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;
const BASE = "/admin/students";
const time = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const tel = (p: string | null) => p?.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3") ?? "-";
const field = `${selectClass} w-auto!`;
const input = "h-9 px-3 text-13 border border-gray-200 rounded-lg";

// 학생 관리: 등록한 학생 전체(최근 등록 순). 입장 승인은 '입장 승인' 화면에서 한다.
export default async function StudentsPage({ searchParams }: { searchParams: Promise<StudentSearch & { page?: string }> }) {
  const params = await searchParams;
  const staff = await logStaffView(BASE, params);
  const where = studentSearchWhere(params);
  // 요약 카드: 지금 조건(학교 등)에서 수령·택배 상태별 학생 수. 각 카드는 자기 조건만 바꿔 센다.
  const countOf = (over: Partial<StudentSearch>) => prisma.student.count({ where: studentSearchWhere({ ...params, ...over }) });
  const summaryKeys = [...Object.keys(RECEIVE_STATUSES).map((v) => ["receive", v] as const), ["delivery", "yes"] as const];
  const [total, schools, years, ...summaryCounts] = await Promise.all([
    prisma.student.count({ where }),
    prisma.school.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id: true, name: true, year: true } }),
    prisma.student.findMany({ distinct: ["admissionYear"], select: { admissionYear: true }, orderBy: { admissionYear: "desc" } }),
    ...summaryKeys.map(([k, v]) => countOf({ [k]: v })),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = pageOf(params.page, pages);
  const students = await prisma.student.findMany({
    where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
    include: { school: { select: { name: true } }, orders: { where: { status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" },
      select: { id: true, orderNumber: true, deliveryAddress: true, items: { select: { quantity: true, receivedQty: true, fulfillment: true } } } } },
  });
  const filtered = activeStudentFilters(params);

  type Row = (typeof students)[number];
  // 학생의 주문(취소 제외) 품목을 합쳐 수령·택배 수량을 센다
  const qty = (s: Row) => {
    const items = s.orders.flatMap((o) => o.items);
    const sum = (list: typeof items, f: (i: (typeof items)[number]) => number) => list.reduce((n, i) => n + f(i), 0);
    const parcel = items.filter((i) => i.fulfillment === "DELIVERY");
    return {
      total: sum(items, (i) => i.quantity), received: sum(items, (i) => Math.min(i.receivedQty, i.quantity)),
      parcel: sum(parcel, (i) => i.quantity), shipped: sum(parcel, (i) => Math.min(i.receivedQty, i.quantity)),
      address: s.orders.find((o) => o.deliveryAddress)?.deliveryAddress,
    };
  };
  const columns: Column<Row>[] = [
    { key: "name", header: "학생", render: (s) => <div className="whitespace-nowrap"><b className="font-semibold">{s.name}</b> <GenderBadge gender={s.gender} /><small className="block text-11 text-gray-500">{s.school.name}</small></div> },
    { key: "admission", header: "입학 · 체격", render: (s) => <div className="whitespace-nowrap">{s.admissionYear} · {s.admissionGrade}학년<small className="block text-11 text-gray-500">{s.heightCm ?? "-"}cm · {s.weightKg ?? "-"}kg · 출신 {s.previousSchool || "-"}</small></div> },
    { key: "phone", header: "연락처", render: (s) => <div className="whitespace-nowrap">보호자 {tel(s.guardianPhone)}{s.phone && <small className="block text-11 text-gray-500">학생 {tel(s.phone)}</small>}</div> },
    { key: "at", header: "등록 · 입장", render: (s) => <div className="whitespace-nowrap text-12 text-gray-500">{time(s.createdAt)}{s.admittedAt && <small className="block text-11">입장 {time(s.admittedAt)}</small>}</div> },
    { key: "receive", header: "수령 · 택배", render: (s) => {
      const q = qty(s);
      if (q.total === 0) return <span className="text-gray-300">-</span>;
      const [label, variant] = q.received >= q.total ? ["수령 완료", "success"] as const : q.received > 0 ? ["일부 수령", "warning"] as const : ["수령 전", "default"] as const;
      return (
        <div className="whitespace-nowrap" title={q.address ?? undefined}>
          <Badge size="small" variant={variant}>{label}</Badge> <span className="text-12 text-gray-600">{q.received}/{q.total}벌</span>
          {q.parcel > 0 && <small className="block mt-0.5 text-11 text-gray-500">택배 {q.parcel}벌{q.shipped > 0 && <span className="text-green-700"> · 발송 {q.shipped}</span>}</small>}
        </div>
      );
    } },
    { key: "state", header: "상태", render: (s) => s.orders[0]
      ? <Link href={`/admin/orders/${s.orders[0].id}`} className="font-semibold text-primary-600 hover:underline whitespace-nowrap">{s.orders[0].orderNumber}</Link>
      : <div className="flex items-center gap-2 whitespace-nowrap">
          {s.admittedAt ? <Badge size="small">입장 · 주문 전</Badge> : <Link href="/admin/admission"><Badge size="small" variant="warning">입장 대기</Badge></Link>}
          <Link href={`${BASE}/${s.id}/order`} className="text-12 font-semibold text-primary-600 hover:underline">구입 입력</Link>
        </div> },
  ];

  const select = (name: keyof StudentSearch, label: string, options: [string, string][]) => (
    <select name={name} defaultValue={params[name] ?? ""} aria-label={label} className={field}>
      <option value="">{label} 전체</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">학생 관리</h1>
        <p className="mt-1 text-13 text-gray-500">사이트에서 등록한 학생 전체입니다(최근 등록 순). 입장 승인은 <Link href="/admin/admission" className="text-primary-600 hover:underline">입장 승인</Link>에서 합니다.</p>
        </div>
        <Link href={`${BASE}/new`} className={buttonClass("primary", "small")}>학생 직접 등록</Link>
      </header>

      {/* GET 폼: 조건이 주소에 남는다. key: 초기화·뒤로 가기(클라이언트 이동) 때 입력칸을 새 조건으로 다시 그린다. */}
      <form key={JSON.stringify({ ...params, page: undefined })} role="search" className="mt-7 p-4 bg-white border border-gray-200 rounded-xl flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <input name="q" defaultValue={params.q ?? ""} placeholder="이름·학교·출신 학교·연락처·주문번호 등 (띄어쓰기로 여러 단어)" aria-label="검색어" className={`${input} flex-1 min-w-64`} />
          <Button type="submit" size="small" className="h-9! px-5!">검색</Button>
          <Link href={BASE} aria-disabled={!filtered} className={`${buttonClass("outline", "small")} h-9! inline-flex items-center ${filtered ? "" : "pointer-events-none opacity-40"}`}>초기화</Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {select("school", "학교", schools.map((s) => [s.id, `${s.name} (${s.year})`]))}
          {select("year", "입학 연도", years.map(({ admissionYear: y }) => [String(y), `${y}년`]))}
          {select("grade", "학년", [1, 2, 3].map((g) => [String(g), `${g}학년`]))}
          {select("gender", "성별", STUDENT_GENDERS.map((g) => [g, g]))}
          {/* 입장 대기 학생은 측정 > 입장 승인에서 본다 */}
          {select("status", "상태", Object.entries(STUDENT_STATUSES).filter(([k]) => k !== "waiting"))}
          {select("receive", "수령", Object.entries(RECEIVE_STATUSES))}
          {select("delivery", "택배", Object.entries(DELIVERY_FILTERS))}
          <span className="flex items-center gap-1 text-13 text-gray-600">
            등록일
            <input name="from" type="date" defaultValue={params.from ?? ""} aria-label="등록일 시작" className={input} />
            ~
            <input name="to" type="date" defaultValue={params.to ?? ""} aria-label="등록일 끝" className={input} />
          </span>
        </div>
      </form>

      {/* 요약 카드: 누르면 그 조건으로 거르고, 다시 누르면 푼다. 학교를 먼저 고르면 학교별 현황이 된다. */}
      <nav className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4" aria-label="수령·택배 현황">
        {summaryKeys.map(([k, v], i) => {
          const active = params[k] === v;
          const next = new URLSearchParams(Object.entries({ ...params, page: undefined, [k]: active ? undefined : v }).filter((e): e is [string, string] => !!e[1]));
          const label = k === "receive" ? RECEIVE_STATUSES[v as keyof typeof RECEIVE_STATUSES] : DELIVERY_FILTERS.yes;
          return (
            <Link key={`${k}-${v}`} href={`${BASE}?${next}`} aria-current={active ? "page" : undefined}
              className={`flex flex-col px-4 py-3 rounded-xl border bg-white ${active ? "border-primary-900 ring-1 ring-primary-900" : "border-gray-200 hover:border-gray-400"}`}>
              <span className="text-12 text-gray-500">{label}</span>
              <span className="text-20 font-bold text-gray-900">{summaryCounts[i]}<small className="ml-0.5 text-13 font-normal text-gray-500">명</small></span>
            </Link>
          );
        })}
      </nav>

      <section className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-13 text-gray-600">
            {filtered ? `조건 ${filtered}개로 ` : ""}<b>{total}</b>명{total > PAGE_SIZE && ` · ${page}/${pages} 페이지`}
          </p>
          {/* 지금 검색 조건 그대로, 학교마다 시트 하나. 개인정보 전체라 최고 관리자만 */}
          {staff.role === "ADMIN" && total > 0 && <a href={`${BASE}/export?${new URLSearchParams(Object.entries({ ...params, page: undefined }).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""))}`} className={buttonClass("outline", "small")} download>엑셀 다운로드</a>}
        </div>
        <Table columns={columns} data={students} getRowKey={(s) => s.id}
          emptyMessage={filtered ? <>조건에 맞는 학생이 없습니다. <Link href={BASE} className="font-semibold text-primary-600">초기화</Link></> : "등록된 학생이 없습니다."} />
        <Pagination page={page} pages={pages} href={pageHref(BASE, params)} />
      </section>
    </>
  );
}
