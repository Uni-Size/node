import { logStaffView } from "@/lib/admin-api";
import Link from "next/link";
import type { GarmentPart, Season } from "@prisma/client";
import { X } from "lucide-react";
import { bySize, genderLabel, partLabel, seasonLabel } from "@/lib/presentation";
import { loadSchoolFilter, registrationOpen } from "@/lib/school-filter";
import { type Count, fittingNote, loadStockReport, loadStockStudents, periodOf, periodQuery } from "@/lib/stock-report";
import { buttonClass } from "@/components/ui/Button";

export const dynamic = "force-dynamic";

type School = { id: string; name: string; year: number; fittingStartsAt: Date | null; fittingEndsAt: Date | null };
const day = (d: Date | null) => d?.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) ?? "";
const period = (s: School) => (s.fittingStartsAt || s.fittingEndsAt ? `${day(s.fittingStartsAt) || "?"} ~ ${day(s.fittingEndsAt) || "?"}` : "측정 기간 미정");
function phase(s: School, now = new Date()) {
  if (!s.fittingStartsAt && !s.fittingEndsAt) return null;
  if (s.fittingStartsAt && now < s.fittingStartsAt) return { label: "측정 전", tone: "bg-gray-100 text-gray-600" };
  if (registrationOpen(s, now)) return { label: "측정 중", tone: "bg-primary-050 text-primary-700" };
  return { label: "측정 종료", tone: "bg-gray-900 text-white" };
}

type Params = { school?: string; period?: string; from?: string; to?: string; cs?: string; sku?: string; kind?: string };

export default async function ReservationPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  await logStaffView("/admin/stock", params);
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  const shown = school ? [school] : schools;
  const per = periodOf(params);
  const { sections, outside } = await loadStockReport(shown, per);

  // 링크는 학교·기간을 유지한다. 칸(학교·SKU·예약/출고)을 고르면 학생 목록 패널을 연다.
  const query = (q: { school?: string; per?: typeof per; cell?: { cs: string; sku: string; kind: string } }) =>
    `?${new URLSearchParams({ ...(q.school && { school: q.school }), ...periodQuery(q.per ?? per), ...q.cell })}`;
  const here = query({ school: schoolId });

  const cellSchool = schools.find((s) => s.id === params.cs);
  const kind = params.kind === "shipped" ? "shipped" : "reserved";
  const students = cellSchool && params.sku ? await loadStockStudents(cellSchool, params.sku, kind, per) : null;
  const cellLabel = cellSchool && params.sku && sections.find((x) => x.school.id === cellSchool.id)?.rows.flatMap((r) => r.sizes.map((s) => ({ ...s, name: r.name }))).find((s) => s.skuId === params.sku);

  const td = "p-0 text-center border-b border-l border-gray-100";
  const Cell = ({ count, cs, sku }: { count?: Count; cs: string; sku: string }) => {
    if (!count) return <td className={`${td} text-gray-300`}><div className="flex items-center justify-center h-16">·</div></td>;
    const link = (k: "reserved" | "shipped", n: number, label: string, cls: string) => n > 0
      ? <Link href={query({ school: schoolId, cell: { cs, sku, kind: k } })} scroll={false} className={`${cls} rounded px-1.5 hover:bg-primary-050 hover:text-primary-700 underline-offset-2 hover:underline`}>{label} <b>{n}</b></Link>
      : <span className={`${cls} text-gray-300`}>{label} <b>0</b></span>;
    return (
      <td className={td}>
        <div className="flex flex-col items-center justify-center h-16 px-2 text-12 leading-tight whitespace-nowrap">
          {link("reserved", count.reserved, "예약", "text-gray-900 [&_b]:text-15")}
          {link("shipped", count.shipped, "출고", "text-gray-600 [&_b]:text-13")}
          {count.order > 0 && <span className="text-11 font-semibold text-red-600">발주 {count.order}</span>}
        </div>
      </td>
    );
  };

  const presetBtn = (active: boolean) => `px-3 py-1.5 rounded-lg border text-13 ${active ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200"}`;
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">예약 현황</h1>
          <p className="mt-1 text-13 text-gray-500">
            학교 · 품목 · 사이즈별로 전체 학생의 <b>예약</b>(승인됐지만 아직 받아가지 않은 수량)과 <b>출고</b>(받아간 수량)입니다. 숫자를 누르면 학생 목록을 볼 수 있어요. 빨간 <b>발주</b>는 매장에 없어 입고를 기다리는(추가 발주할) 수량입니다.
          </p>
        </div>
        <a href={`/admin/stock/export${here}`} className={buttonClass("outline", "small")} download>엑셀 다운로드</a>
      </header>

      <nav className="flex flex-wrap gap-2 mt-6" aria-label="학교">
        {[null, ...schools].map((s) => {
          const active = (s?.id ?? undefined) === schoolId;
          return (
            <Link key={s?.id ?? "all"} href={query({ school: s?.id })} aria-current={active ? "page" : undefined}
              className={`flex flex-col px-3.5 py-2 rounded-xl border text-left ${active ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-800 border-gray-200 hover:border-gray-400"}`}>
              <span className="text-14 font-semibold">{s ? s.name : "전체 학교"}</span>
              <span className={`text-11 ${active ? "text-gray-300" : "text-gray-500"}`}>{s ? `${s.year} · ${period(s)}` : `${schools.length}곳`}</span>
            </Link>
          );
        })}
      </nav>

      {/* 집계 기간: 기본은 측정 종료일까지, 전체 기간, 또는 주문일 범위를 직접 */}
      <section className="flex flex-wrap items-center gap-2 mt-4 p-3 bg-white border border-gray-200 rounded-xl" aria-label="집계 기간">
        <span className="text-13 font-semibold text-gray-700 mr-1">집계 기간</span>
        <Link href={query({ school: schoolId, per: { mode: "fitting" } })} aria-current={per.mode === "fitting" ? "page" : undefined} className={presetBtn(per.mode === "fitting")}>측정 종료일까지</Link>
        <Link href={query({ school: schoolId, per: { mode: "all" } })} aria-current={per.mode === "all" ? "page" : undefined} className={presetBtn(per.mode === "all")}>전체 기간</Link>
        <form className="flex flex-wrap items-center gap-1.5 text-13" action="/admin/stock">
          {schoolId && <input type="hidden" name="school" value={schoolId} />}
          <input type="hidden" name="period" value="custom" />
          <input type="date" name="from" defaultValue={per.mode === "custom" ? per.from : ""} aria-label="주문일 시작" className={`h-8 px-2 border rounded-lg ${per.mode === "custom" ? "border-gray-900" : "border-gray-200"}`} />
          ~
          <input type="date" name="to" defaultValue={per.mode === "custom" ? per.to : ""} aria-label="주문일 끝" className={`h-8 px-2 border rounded-lg ${per.mode === "custom" ? "border-gray-900" : "border-gray-200"}`} />
          <button type="submit" className={presetBtn(per.mode === "custom")}>직접 설정</button>
        </form>
        <p className="w-full text-12 text-gray-500">
          {per.mode === "fitting" ? "학교마다 자기 측정 종료일까지 들어온 주문만 셉니다." : per.mode === "all" ? "기간 상관없이 모든 주문을 셉니다." : `주문일 ${per.from ?? "처음"} ~ ${per.to ?? "오늘"} 주문만 셉니다.`}
          {outside > 0 && ` 기간 밖 주문 ${outside}건 제외.`}
        </p>
      </section>

      {sections.map(({ school: s, rows, total }) => {
        const p = phase(s);
        return (
          <section key={s.id} className="mt-8">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 border-b-2 border-gray-900">
              <h2 className="text-18 font-bold text-gray-900">{s.name} <small className="text-13 font-normal text-gray-500">{s.year}</small></h2>
              <span className="text-13 text-gray-600">측정 기간 {period(s)}{per.mode === "fitting" ? ` (${fittingNote(s)})` : ""}</span>
              {p && <span className={`px-2 py-0.5 rounded-full text-11 font-semibold ${p.tone}`}>{p.label}</span>}
              <span className="ml-auto text-13 text-gray-700">예약 <b>{total.reserved}</b> · 출고 <b>{total.shipped}</b>{total.order > 0 && <b className="ml-1 text-red-600">· 발주 {total.order}</b>}</span>
            </header>
            {rows.length === 0 && <p className="mt-3 p-6 text-center text-14 text-gray-500 bg-white border border-gray-200 rounded-xl">이 학교에서 파는 품목이 없습니다.</p>}

            {/* 동복/하복 → 상의/하의(사이즈 체계가 달라 표를 나눈다) */}
            {(["WINTER", "SUMMER"] as Season[]).flatMap((season) => (["TOP", "BOTTOM"] as GarmentPart[]).map((part) => {
              const group = rows.filter((r) => r.season === season && r.part === part);
              if (group.length === 0) return null;
              const sizes = [...new Set(group.flatMap((r) => r.sizes.map((x) => x.size)))].sort(bySize);
              return (
                <div key={`${season}-${part}`} className="mt-4">
                  <h3 className="mb-2 text-15 font-semibold text-gray-800">{seasonLabel[season]} · {partLabel[part]} <small className="text-12 font-normal text-gray-500">{group.length}개 품목</small></h3>
                  <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                    <table className="w-full border-collapse text-13">
                      <thead className="bg-gray-100 text-gray-700">
                        <tr>
                          <th className="sticky left-0 z-10 p-3 text-left font-semibold bg-gray-100 border-b border-gray-200 whitespace-nowrap">품목</th>
                          {sizes.map((size) => <th key={size} className="p-3 min-w-20 font-semibold border-b border-l border-gray-200">{size}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {group.map((r) => (
                          <tr key={r.id}>
                            <th className="sticky left-0 z-10 p-3 text-left font-normal bg-white border-b border-gray-100 whitespace-nowrap">
                              <Link href={`/admin/catalog/products/${r.id}`} className="font-semibold text-primary-600 hover:underline">{r.name}</Link>
                              <small className="block text-11 text-gray-500">{genderLabel[r.gender]}</small>
                            </th>
                            {sizes.map((size) => { const x = r.sizes.find((k) => k.size === size); return x ? <Cell key={size} count={x.count} cs={s.id} sku={x.skuId} /> : <Cell key={size} cs={s.id} sku="" />; })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            }))}
          </section>
        );
      })}

      {/* 칸을 누르면: 이 품목·사이즈를 예약 중인/받아간 학생 */}
      {students && cellSchool && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <Link href={here} scroll={false} aria-label="닫기" className="absolute inset-0 bg-black/30" />
          <aside className="relative w-full max-w-md h-full overflow-y-auto bg-white shadow-xl" aria-label="학생 목록">
            <header className="sticky top-0 flex items-start justify-between gap-3 p-4 bg-white border-b border-gray-200">
              <div>
                <p className="text-12 text-gray-500">{cellSchool.name}</p>
                <h2 className="text-16 font-bold text-gray-900">{cellLabel ? `${cellLabel.name} ${cellLabel.size}` : "품목"} · {kind === "reserved" ? "예약" : "출고"} {students.reduce((n, r) => n + r.qty, 0)}벌</h2>
                <p className="text-12 text-gray-500">{students.length}명 · {kind === "reserved" ? "아직 받아가지 않은 학생" : "받아간 학생"}</p>
              </div>
              <Link href={here} scroll={false} aria-label="닫기" className="p-1 text-gray-500 hover:text-gray-900"><X size={20} /></Link>
            </header>
            <ul>
              {students.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
                  <div className="min-w-0">
                    <p className="text-14 font-semibold text-gray-900">{r.student.name} <span className="font-normal text-gray-500">× {r.qty}</span>{kind === "reserved" && r.waiting && <span className="ml-1.5 text-11 font-semibold text-red-600">입고 대기</span>}</p>
                    <p className="text-12 text-gray-500">{r.student.guardianPhone} · 주문 {day(r.createdAt)}{kind === "shipped" && r.handedAt ? ` · 수령 ${day(r.handedAt)}` : ""}</p>
                  </div>
                  <Link href={`/admin/orders/${r.id}`} className="ml-auto text-12 font-semibold text-primary-600 hover:underline whitespace-nowrap">{r.orderNumber}</Link>
                </li>
              ))}
              {students.length === 0 && <li className="p-6 text-center text-14 text-gray-500">학생이 없습니다.</li>}
            </ul>
          </aside>
        </div>
      )}
    </>
  );
}
