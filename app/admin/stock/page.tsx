import { logStaffView } from "@/lib/admin-api";
import Link from "next/link";
import type { GarmentPart, Season } from "@prisma/client";
import { X } from "lucide-react";
import { genderLabel, partLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { loadSchoolFilter, registrationOpen } from "@/lib/school-filter";
import { type Count, type ItemStatus, fittingNote, loadStockReport, loadStockStudents, periodOf, periodQuery } from "@/lib/stock-report";
import { Button, buttonClass } from "@/components/ui/Button";

export const dynamic = "force-dynamic";

type School = { id: string; name: string; year: number; fittingStartsAt: Date | null; fittingEndsAt: Date | null };
const field = `${selectClass} w-auto!`;
const input = "h-9 px-3 text-13 border border-gray-200 rounded-lg";
const day = (d: Date | null) => d?.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) ?? "";
const shortDay = (d: Date | null) => day(d).replace(/\s/g, "").replace(/\.$/, ""); // "12. 14." → "12.14" (탭 카드용)
const period = (s: School, fmt = day) => (s.fittingStartsAt || s.fittingEndsAt ? `${fmt(s.fittingStartsAt) || "?"} ~ ${fmt(s.fittingEndsAt) || "?"}` : "측정 기간 미정");
// 탭 순서: 측정 시작일이 빠른 학교부터(같으면 종료일), 기간 미정은 맨 뒤.
const time = (d: Date | null) => d?.getTime() ?? Infinity;
const byFitting = (a: School, b: School) => time(a.fittingStartsAt) - time(b.fittingStartsAt) || time(a.fittingEndsAt) - time(b.fittingEndsAt) || a.name.localeCompare(b.name, "ko");
function phase(s: School, now = new Date()) {
  if (!s.fittingStartsAt && !s.fittingEndsAt) return null;
  if (s.fittingStartsAt && now < s.fittingStartsAt) return { label: "측정 전", tone: "bg-gray-100 text-gray-600", dot: "bg-gray-300" };
  if (registrationOpen(s, now)) return { label: "측정 중", tone: "bg-primary-050 text-primary-700", dot: "bg-green-500" };
  return { label: "측정 종료", tone: "bg-gray-900 text-white", dot: "bg-gray-900" };
}

type Params = { school?: string; period?: string; from?: string; to?: string; cs?: string; sku?: string; f?: string; q?: string };

export default async function ReservationPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  await logStaffView("/admin/stock", params);
  // 학교는 탭으로 하나씩 본다. 고른 학교가 없으면 첫 탭(측정이 가장 빠른 학교).
  const filter = await loadSchoolFilter(params.school);
  const schools = [...filter.schools].sort(byFitting);
  const school = filter.school ?? schools[0];
  const schoolId = school?.id;
  const shown = school ? [school] : [];
  const per = periodOf(params);
  const { sections, outside } = await loadStockReport(shown, per);

  // 링크는 학교·기간을 유지한다. 칸(학교·SKU)을 고르면 학생 목록 패널을 연다(f = 상태 탭, q = 이름 검색).
  type CellQuery = { cs: string; sku: string; f?: string; q?: string };
  const query = (q: { school?: string; per?: typeof per; cell?: CellQuery }) =>
    `?${new URLSearchParams(Object.entries({ school: q.school, ...periodQuery(q.per ?? per), ...q.cell }).filter((e): e is [string, string] => !!e[1]))}`;
  const here = query({ school: schoolId });

  const cellSchool = schools.find((s) => s.id === params.cs);
  const all = cellSchool && params.sku ? await loadStockStudents(cellSchool, params.sku, per) : null;
  const tab = (["waiting", "reserved", "done"] as const).find((t) => t === params.f);
  const q = params.q?.trim() ?? "";
  const students = all?.filter((r) => (!tab || r.status === tab) && (!q || r.student.name.includes(q) || r.student.guardianPhone.includes(q)));
  const cellLabel = cellSchool && params.sku && sections.find((x) => x.school.id === cellSchool.id)?.rows.flatMap((r) => r.sizes.map((s) => ({ ...s, name: r.name }))).find((s) => s.skuId === params.sku);

  const td = "p-0 text-center border-b border-l first:border-l-0 border-gray-100";
  const Bar = ({ count, className = "" }: { count: Count; className?: string }) => {
    // 전체 = 예약 + 출고. 초록 출고, 빨강 발주(입고 대기), 회색 매장에 있는데 아직 안 받아간 예약.
    const total = count.reserved + count.shipped;
    if (total === 0) return null;
    const pct = (n: number) => `${(n / total) * 100}%`;
    return (
      <div className={`flex w-full h-1.5 overflow-hidden rounded-full bg-gray-200 ${className}`} role="img" aria-label={`${total}벌 중 출고 ${count.shipped}, 발주 ${count.order}`}>
        <span className="bg-green-500" style={{ width: pct(count.shipped) }} />
        <span className="bg-red-500" style={{ width: pct(count.order) }} />
      </div>
    );
  };
  // 칸 전체가 링크: 숫자 몇 개 + 막대 + 학생 수만. 명단은 패널에서(한 칸에 100명까지 있을 수 있다).
  const Cell = ({ count, cs, sku, people = 0 }: { count?: Count; cs: string; sku: string; people?: number }) => {
    if (!count) return <td className={`${td} text-gray-300`}><div className="flex items-center justify-center h-24">·</div></td>;
    const body = (
      <>
        <span className="text-gray-900">예약 <b className="text-15">{count.reserved}</b></span>
        <span className="text-gray-600">출고 <b className="text-13">{count.shipped}</b></span>
        {count.order > 0 && <span className="text-11 font-semibold text-red-600">발주 {count.order}</span>}
        <Bar count={count} className="max-w-16 mt-1.5" />
        {people > 0 && <span className="mt-1 text-11 text-primary-600">학생 {people}명</span>}
      </>
    );
    const box = "flex flex-col items-center justify-center h-24 px-2 text-12 leading-tight whitespace-nowrap";
    const active = params.cs === cs && params.sku === sku;
    return (
      <td className={`${td} ${active ? "bg-primary-050" : ""}`}>
        {people > 0
          ? <Link href={query({ school: schoolId, cell: { cs, sku } })} scroll={false} className={`${box} hover:bg-primary-050`}>{body}</Link>
          : <div className={`${box} [&_span]:text-gray-300`}>{body}</div>}
      </td>
    );
  };

  const filtered = per.mode !== "fitting";
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">예약 현황</h1>
          <p className="mt-1 text-13 text-gray-500">
            학교 · 품목 · 사이즈별로 전체 학생의 <b>예약</b>(승인됐지만 아직 받아가지 않은 수량)과 <b>출고</b>(받아간 수량)입니다. 칸을 누르면 학생 목록을 볼 수 있어요. 빨간 <b>발주</b>는 매장에 없어 입고를 기다리는(추가 발주할) 수량입니다. 칸 아래 막대는 주문된 수량 중 <span className="text-green-700">초록 출고</span> · <span className="text-red-600">빨강 발주</span> · 회색 남은 예약입니다.
          </p>
        </div>
        <a href={`/admin/stock/export${here}`} className={buttonClass("outline", "small")} download>엑셀 다운로드</a>
      </header>

      {/* 검색 섹션(품목 관리와 같은 GET 폼): 조건이 주소에 남아 새로고침·공유해도 유지된다.
          key: 초기화·뒤로 가기에도 입력칸이 이전 값을 들고 있지 않게 조건이 바뀌면 폼을 새로 그린다. */}
      <form key={JSON.stringify({ schoolId, per })} action="/admin/stock" role="search" className="mt-7 p-4 bg-white border border-gray-200 rounded-xl flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {schoolId && <input type="hidden" name="school" value={schoolId} />}
          <select name="period" defaultValue={per.mode === "fitting" ? "" : per.mode} aria-label="집계 기간" className={field}>
            <option value="">측정 기간</option>
            <option value="all">전체 기간</option>
            <option value="custom">주문일 직접 설정</option>
          </select>
          <span className="flex items-center gap-1 text-13 text-gray-600">
            <input type="date" name="from" defaultValue={per.mode === "custom" ? per.from : ""} aria-label="주문일 시작" className={input} />
            ~
            <input type="date" name="to" defaultValue={per.mode === "custom" ? per.to : ""} aria-label="주문일 끝" className={input} />
          </span>
          <Button type="submit" size="small" className="h-9! px-5!">검색</Button>
          <Link href={`/admin/stock${query({ school: schoolId, per: { mode: "fitting" } })}`} aria-disabled={!filtered} className={`${buttonClass("outline", "small")} h-9! inline-flex items-center ${filtered ? "" : "pointer-events-none opacity-40"}`}>초기화</Link>
        </div>
        <p className="text-12 text-gray-500">
          {per.mode === "fitting" ? "학교마다 자기 측정 기간(시작일 ~ 종료일) 안에 들어온 주문만 셉니다." : per.mode === "all" ? "기간 상관없이 모든 주문을 셉니다." : `주문일 ${per.from ?? "처음"} ~ ${per.to ?? "오늘"} 주문만 셉니다.`}
          {outside > 0 && ` 기간 밖 주문 ${outside}건 제외.`}
          {" "}주문일을 넣으면 측정 기간 대신 그 날짜로 셉니다.
        </p>
      </form>

      {/* 학교 탭: 학교가 많아 가로 스크롤 대신 줄바꿈되는 카드로. 기간 조건은 유지한 채 학교만 바꾼다. */}
      <nav className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2 mt-6" aria-label="학교">
        {schools.map((s) => {
          const active = s.id === schoolId;
          const p = phase(s);
          return (
            <Link key={s.id} href={query({ school: s.id })} aria-current={active ? "page" : undefined}
              className={`flex flex-col gap-1 px-3.5 py-2.5 rounded-xl border bg-white transition-colors ${active ? "border-primary-900 ring-1 ring-primary-900" : "border-gray-200 hover:border-gray-400"} ${!active && p?.label === "측정 종료" ? "opacity-60" : ""}`}>
              <span className={`truncate text-14 ${active ? "font-bold text-gray-900" : "font-semibold text-gray-800"}`}>{s.name}</span>
              <span className="flex items-center gap-1.5 text-12 text-gray-500 whitespace-nowrap">
                <span className={`size-1.5 shrink-0 rounded-full ${p?.dot ?? "bg-gray-200"}`} aria-hidden />
                {p ? `${p.label} · ` : ""}{period(s, shortDay)}
              </span>
            </Link>
          );
        })}
      </nav>
      {schools.length === 0 && <p className="mt-6 p-6 text-center text-14 text-gray-500 bg-white border border-gray-200 rounded-xl">등록된 학교가 없습니다.</p>}

      {sections.map(({ school: s, rows, total }) => {
        const p = phase(s);
        return (
          <section key={s.id} className="mt-6">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 border-b-2 border-gray-900">
              <h2 className="text-18 font-bold text-gray-900">{s.name} <small className="text-13 font-normal text-gray-500">{s.year}</small></h2>
              <span className="text-13 text-gray-600">측정 기간 {period(s)}{per.mode === "fitting" ? ` (${fittingNote(s)})` : ""}</span>
              {p && <span className={`px-2 py-0.5 rounded-full text-11 font-semibold ${p.tone}`}>{p.label}</span>}
              <span className="ml-auto text-13 text-gray-700">예약 <b>{total.reserved}</b> · 출고 <b>{total.shipped}</b>{total.order > 0 && <b className="ml-1 text-red-600">· 발주 {total.order}</b>}</span>
            </header>
            {rows.length === 0 && <p className="mt-3 p-6 text-center text-14 text-gray-500 bg-white border border-gray-200 rounded-xl">이 학교에서 파는 품목이 없습니다.</p>}

            {/* 동복/하복 → 상의/하의로 묶고, 품목마다 사이즈가 달라 표를 품목별로(그 품목의 사이즈만 열로) */}
            {(["WINTER", "SUMMER"] as Season[]).flatMap((season) => (["TOP", "BOTTOM"] as GarmentPart[]).map((part) => {
              const group = rows.filter((r) => r.season === season && r.part === part);
              if (group.length === 0) return null;
              return (
                <div key={`${season}-${part}`} className="mt-4">
                  <h3 className="mb-2 text-15 font-semibold text-gray-800">{seasonLabel[season]} · {partLabel[part]} <small className="text-12 font-normal text-gray-500">{group.length}개 품목</small></h3>
                  {group.map((r) => (
                    <div key={r.id} className="mt-3">
                      <h4 className="mb-1.5 text-14">
                        <Link href={`/admin/catalog/products/${r.id}`} className="font-semibold text-primary-600 hover:underline">{r.name}</Link>
                        <small className="ml-1.5 text-12 text-gray-500">{genderLabel[r.gender]}</small>
                      </h4>
                      <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                        <table className="w-full border-collapse text-13">
                          <thead className="bg-gray-100 text-gray-700">
                            <tr>{r.sizes.map((x) => <th key={x.skuId} className="p-3 min-w-20 font-semibold border-b border-l first:border-l-0 border-gray-200">{x.size}</th>)}</tr>
                          </thead>
                          <tbody>
                            <tr>{r.sizes.map((x) => <Cell key={x.skuId} count={x.count} cs={s.id} sku={x.skuId} people={x.people} />)}</tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              );
            }))}
          </section>
        );
      })}

      {/* 칸을 누르면: 이 품목·사이즈를 주문한 학생 전부. 상태 탭·이름 검색으로 100명이어도 찾기 쉽게. */}
      {all && students && cellSchool && params.sku && (() => {
        const cell = { cs: cellSchool.id, sku: params.sku };
        const n = (t?: ItemStatus) => all.filter((r) => !t || r.status === t).length;
        const tabs: [ItemStatus | undefined, string, string][] = [[undefined, "전체", "text-gray-900"], ["waiting", "입고 대기", "text-red-600"], ["reserved", "받을 예정", "text-gray-700"], ["done", "다 받음", "text-green-700"]];
        const badge: Record<ItemStatus, [string, string]> = { waiting: ["입고 대기", "bg-red-050 text-red-700"], reserved: ["받을 예정", "bg-gray-100 text-gray-700"], done: ["다 받음", "bg-green-050 text-green-700"] };
        return (
          <div className="fixed inset-0 z-40 flex justify-end">
            <Link href={here} scroll={false} aria-label="닫기" className="absolute inset-0 bg-black/30" />
            <aside className="relative flex flex-col w-full max-w-lg h-full bg-white shadow-xl" aria-label="학생 목록">
              <header className="p-4 border-b border-gray-200">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-12 text-gray-500">{cellSchool.name}</p>
                    <h2 className="text-16 font-bold text-gray-900">{cellLabel ? `${cellLabel.name} ${cellLabel.size}` : "품목"}</h2>
                  </div>
                  <Link href={here} scroll={false} aria-label="닫기" className="p-1 text-gray-500 hover:text-gray-900"><X size={20} /></Link>
                </div>
                {cellLabel && (
                  <div className="mt-3">
                    <p className="flex justify-between text-13 text-gray-700">
                      <span>주문 <b>{cellLabel.count.reserved + cellLabel.count.shipped}</b>벌 · 학생 <b>{cellLabel.people}</b>명</span>
                      <span>출고 <b className="text-green-700">{cellLabel.count.shipped}</b> · 예약 <b>{cellLabel.count.reserved}</b>{cellLabel.count.order > 0 && <> · 발주 <b className="text-red-600">{cellLabel.count.order}</b></>}</span>
                    </p>
                    <Bar count={cellLabel.count} className="h-2! mt-1.5" />
                  </div>
                )}
                <nav className="flex gap-1 mt-3" aria-label="상태">
                  {tabs.map(([t, label, tone]) => (
                    <Link key={label} href={query({ school: schoolId, cell: { ...cell, f: t, q } })} scroll={false} aria-current={tab === t ? "page" : undefined}
                      className={`flex-1 px-2 py-1.5 rounded-lg text-center text-12 border ${tab === t ? "bg-gray-900 text-white border-gray-900" : `bg-white border-gray-200 ${tone} hover:border-gray-400`}`}>
                      {label} <b>{n(t)}</b>
                    </Link>
                  ))}
                </nav>
                <form action="/admin/stock" className="flex gap-1.5 mt-2" role="search">
                  {Object.entries({ school: schoolId, ...periodQuery(per), ...cell, f: tab }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
                  <input name="q" defaultValue={q} placeholder="이름·연락처 검색" aria-label="학생 검색" className={`${input} flex-1`} />
                  <Button type="submit" size="small" className="h-9!">검색</Button>
                </form>
              </header>
              <ul className="flex-1 overflow-y-auto">
                {students.map((r) => (
                  <li key={`${r.id}`} className="flex items-center gap-3 px-4 py-2.5 border-b border-gray-100">
                    <span className={`shrink-0 w-16 py-0.5 rounded text-center text-11 font-semibold ${badge[r.status][1]}`}>{badge[r.status][0]}</span>
                    <div className="min-w-0">
                      <p className="text-14 font-semibold text-gray-900 truncate">{r.student.name}</p>
                      <p className="text-12 text-gray-500">{r.student.guardianPhone} · 주문 {day(r.createdAt)}{r.status === "done" && r.handedAt ? ` · 수령 ${day(r.handedAt)}` : ""}</p>
                    </div>
                    <div className="ml-auto text-right shrink-0">
                      <p className="text-13 text-gray-900"><b>{r.received}</b><span className="text-gray-400">/{r.qty}</span> 받음</p>
                      <Link href={`/admin/orders/${r.id}`} className="text-11 font-semibold text-primary-600 hover:underline">{r.orderNumber}</Link>
                    </div>
                  </li>
                ))}
                {students.length === 0 && <li className="p-6 text-center text-14 text-gray-500">{q || tab ? "조건에 맞는 학생이 없습니다." : "학생이 없습니다."}</li>}
              </ul>
            </aside>
          </div>
        );
      })()}
    </>
  );
}
