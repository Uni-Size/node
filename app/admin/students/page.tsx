import { logStaffView } from "@/lib/admin-api";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { selectClass } from "@/lib/presentation";
import { Table, type Column } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { Pagination, pageHref, pageOf } from "@/components/pagination";
import { activeStudentFilters, STUDENT_GENDERS, STUDENT_STATUSES, studentSearchWhere, type StudentSearch } from "@/lib/student-search";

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
  await logStaffView(BASE, params);
  const where = studentSearchWhere(params);
  const [total, schools, years] = await Promise.all([
    prisma.student.count({ where }),
    prisma.school.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id: true, name: true, year: true } }),
    prisma.student.findMany({ distinct: ["admissionYear"], select: { admissionYear: true }, orderBy: { admissionYear: "desc" } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = pageOf(params.page, pages);
  const students = await prisma.student.findMany({
    where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
    include: { school: { select: { name: true } }, orders: { where: { status: { not: "CANCELLED" } }, select: { id: true, orderNumber: true }, orderBy: { createdAt: "desc" }, take: 1 } },
  });
  const filtered = activeStudentFilters(params);

  type Row = (typeof students)[number];
  const columns: Column<Row>[] = [
    { key: "name", header: "학생", render: (s) => <div className="whitespace-nowrap"><b className="font-semibold">{s.name}</b> <small className="text-gray-500">{s.gender}</small><small className="block text-11 text-gray-500">{s.school.name}</small></div> },
    { key: "admission", header: "입학", render: (s) => <div className="whitespace-nowrap">{s.admissionYear} · {s.admissionGrade}학년<small className="block text-11 text-gray-500">출신 {s.previousSchool || "-"}</small></div> },
    { key: "body", header: "키·몸무게", render: (s) => <span className="whitespace-nowrap">{s.heightCm ?? "-"}cm · {s.weightKg ?? "-"}kg</span> },
    { key: "phone", header: "연락처", render: (s) => <div className="whitespace-nowrap">보호자 {tel(s.guardianPhone)}{s.phone && <small className="block text-11 text-gray-500">학생 {tel(s.phone)}</small>}</div> },
    { key: "at", header: "등록 · 입장", render: (s) => <div className="whitespace-nowrap text-12 text-gray-500">{time(s.createdAt)}{s.admittedAt && <small className="block text-11">입장 {time(s.admittedAt)}</small>}</div> },
    { key: "state", header: "상태", render: (s) => s.orders[0]
      ? <Link href={`/admin/orders/${s.orders[0].id}`} className="font-semibold text-primary-600 hover:underline whitespace-nowrap">{s.orders[0].orderNumber}</Link>
      : s.admittedAt ? <Badge size="small">입장 · 주문 전</Badge>
      : <Link href="/admin/admission" className="whitespace-nowrap"><Badge size="small" variant="warning">입장 대기</Badge></Link> },
  ];

  const select = (name: keyof StudentSearch, label: string, options: [string, string][]) => (
    <select name={name} defaultValue={params[name] ?? ""} aria-label={label} className={field}>
      <option value="">{label} 전체</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">학생 관리</h1>
        <p className="mt-1 text-13 text-gray-500">사이트에서 등록한 학생 전체입니다(최근 등록 순). 입장 승인은 <Link href="/admin/admission" className="text-primary-600 hover:underline">입장 승인</Link>에서 합니다.</p>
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
          {select("status", "상태", Object.entries(STUDENT_STATUSES))}
          <span className="flex items-center gap-1 text-13 text-gray-600">
            등록일
            <input name="from" type="date" defaultValue={params.from ?? ""} aria-label="등록일 시작" className={input} />
            ~
            <input name="to" type="date" defaultValue={params.to ?? ""} aria-label="등록일 끝" className={input} />
          </span>
        </div>
      </form>

      <section className="mt-4">
        <p className="mb-2 text-13 text-gray-600">
          {filtered ? `조건 ${filtered}개로 ` : ""}<b>{total}</b>명{total > PAGE_SIZE && ` · ${page}/${pages} 페이지`}
        </p>
        <Table columns={columns} data={students} getRowKey={(s) => s.id}
          emptyMessage={filtered ? <>조건에 맞는 학생이 없습니다. <Link href={BASE} className="font-semibold text-primary-600">초기화</Link></> : "등록된 학생이 없습니다."} />
        <Pagination page={page} pages={pages} href={pageHref(BASE, params)} />
      </section>
    </>
  );
}
