import Link from "next/link";
import type { GarmentPart, Season } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bySize, genderLabel, partLabel, RESERVED_STATUSES, seasonLabel } from "@/lib/presentation";
import { fittingEnd, loadSchoolFilter, registrationOpen, untilFittingEnd } from "@/lib/school-filter";

export const dynamic = "force-dynamic";

// 학교 × 품목 × 사이즈별로 전체 학생이 주문한 수량을 센다.
// 예약 = 승인됐지만 아직 받아가지 않은 수량, 출고 = 받아간 수량,
// 발주 = 예약 중 스태프가 매장에 없다고(예약·입고 대기) 표시한 수량 — 추가 발주할 양. 재고를 세지는 않는다.
type Count = { reserved: number; shipped: number; order: number };
const zero: Count = { reserved: 0, shipped: 0, order: 0 };
const sum = (list: Count[]) => list.reduce((t, c) => ({ reserved: t.reserved + c.reserved, shipped: t.shipped + c.shipped, order: t.order + c.order }), zero);

type School = { id: string; name: string; year: number; fittingStartsAt: Date | null; fittingEndsAt: Date | null };
const day = (d: Date | null) => d?.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" }) ?? "";
const period = (s: School) => (s.fittingStartsAt || s.fittingEndsAt ? `${day(s.fittingStartsAt) || "?"} ~ ${day(s.fittingEndsAt) || "?"}` : "측정 기간 미정");
function phase(s: School, now = new Date()) {
  if (!s.fittingStartsAt && !s.fittingEndsAt) return null;
  if (s.fittingStartsAt && now < s.fittingStartsAt) return { label: "측정 전", tone: "bg-gray-100 text-gray-600" };
  if (registrationOpen(s, now)) return { label: "측정 중", tone: "bg-primary-050 text-primary-700" };
  return { label: "측정 종료", tone: "bg-gray-900 text-white" };
}

const td = "p-0 text-center border-b border-l border-gray-100";
function Cell({ count, strong = false }: { count?: Count; strong?: boolean }) {
  if (!count) return <td className={`${td} text-gray-300`}><div className="flex items-center justify-center h-16">·</div></td>;
  const empty = count.reserved === 0 && count.shipped === 0;
  return (
    <td className={`${td} ${strong ? "bg-gray-050" : ""} ${empty ? "text-gray-300" : "text-gray-900"}`}>
      <div className="flex flex-col items-center justify-center h-16 px-2 text-12 leading-tight whitespace-nowrap">
        <span>예약 <b className="text-15">{count.reserved}</b></span>
        <span className={empty ? "" : "text-gray-600"}>출고 <b className="text-13">{count.shipped}</b></span>
        {count.order > 0 && <span className="text-11 font-semibold text-red-600">발주 {count.order}</span>}
      </div>
    </td>
  );
}

export default async function ReservationPage({ searchParams }: { searchParams: Promise<{ school?: string; period?: string }> }) {
  const params = await searchParams;
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  const shown = school ? [school] : schools;
  // 기본은 측정 종료일까지 들어온 주문만(발주 취합 기준). ?period=all 이면 종료일 이후 주문도 센다.
  const allPeriod = params.period === "all";
  const cutoff = untilFittingEnd(shown);
  const scope = { ...(schoolId && { student: { schoolId } }), ...(!allPeriod && cutoff) };
  const href = (q: { school?: string; all?: boolean }) => `?${new URLSearchParams({ ...(q.school && { school: q.school }), ...(q.all && { period: "all" }) })}`;

  const [sold, items, lateOrders] = await Promise.all([
    prisma.schoolProduct.findMany({
      where: { schoolId: { in: shown.map((s) => s.id) } },
      orderBy: { product: { name: "asc" } },
      select: { schoolId: true, product: { select: { id: true, name: true, pattern: { select: { part: true, gender: true, season: true } }, skus: { select: { id: true, size: true } } } } },
    }),
    // ponytail: 주문 줄을 모두 불러와 학교·SKU별로 더한다(groupBy는 학생의 학교로 묶지 못함). 주문이 수만 줄이 되면 SQL GROUP BY로.
    prisma.orderItem.findMany({
      where: { order: { status: { in: [...RESERVED_STATUSES, "RECEIVED"] }, ...scope } },
      select: { skuId: true, quantity: true, receivedQty: true, stock: true, order: { select: { status: true, student: { select: { schoolId: true } } } } },
    }),
    // 종료일 이후 들어와 위 집계에서 빠진 주문 수
    prisma.order.count({ where: { status: { in: [...RESERVED_STATUSES, "RECEIVED"] }, ...(schoolId && { student: { schoolId } }), NOT: cutoff } }),
  ]);

  // 수령 완료 주문은 받은 수량 = 주문 수량이라 예약 0, 출고만 남는다
  const counts = new Map<string, Count>();
  for (const i of items) {
    const key = `${i.order.student.schoolId}:${i.skuId}`;
    const c = counts.get(key) ?? zero;
    const left = i.quantity - i.receivedQty;
    const waiting = i.stock === "RESERVED" && (RESERVED_STATUSES as readonly string[]).includes(i.order.status) ? left : 0;
    counts.set(key, { reserved: c.reserved + left, shipped: c.shipped + i.receivedQty, order: c.order + waiting });
  }

  const sections = shown.map((s) => {
    const rows = sold.filter((sp) => sp.schoolId === s.id).map(({ product: p }) => ({
      ...p,
      stock: new Map(p.skus.map((k) => [k.size, counts.get(`${s.id}:${k.id}`) ?? zero])),
    }));
    return { school: s, rows, total: sum(rows.flatMap((r) => [...r.stock.values()])) };
  });

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">예약 현황</h1>
        <p className="mt-1 text-13 text-gray-500">
          학교 · 품목 · 사이즈별로 전체 학생의 <b>예약</b>(승인됐지만 아직 받아가지 않은 수량)과 <b>출고</b>(받아간 수량)입니다. 빨간 <b>발주</b>는 매장에 없어 입고를 기다리는(추가 발주할) 수량입니다.
        </p>
      </header>

      <nav className="flex flex-wrap gap-2 mt-6" aria-label="학교">
        {[null, ...schools].map((s) => {
          const active = (s?.id ?? undefined) === schoolId;
          return (
            <Link key={s?.id ?? "all"} href={href({ school: s?.id, all: allPeriod })} aria-current={active ? "page" : undefined}
              className={`flex flex-col px-3.5 py-2 rounded-xl border text-left ${active ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-800 border-gray-200 hover:border-gray-400"}`}>
              <span className="text-14 font-semibold">{s ? s.name : "전체 학교"}</span>
              <span className={`text-11 ${active ? "text-gray-300" : "text-gray-500"}`}>{s ? `${s.year} · ${period(s)}` : `${schools.length}곳`}</span>
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
        <p className="text-12 text-gray-500">
          {allPeriod ? "측정 종료일 이후 주문까지 모두 셉니다." : "학교마다 자기 측정 종료일까지 들어온 주문만 셉니다."}
          {lateOrders > 0 && (allPeriod ? ` 종료일 이후 주문 ${lateOrders}건 포함.` : ` 종료일 이후 주문 ${lateOrders}건 제외.`)}
        </p>
        <nav className="flex gap-1 text-13" aria-label="집계 기간">
          {[false, true].map((all) => (
            <Link key={String(all)} href={href({ school: schoolId, all })} aria-current={all === allPeriod ? "page" : undefined}
              className={`px-3 py-1.5 rounded-lg border ${all === allPeriod ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200"}`}>
              {all ? "전체 기간" : "측정 종료일까지"}
            </Link>
          ))}
        </nav>
      </div>

      {sections.map(({ school: s, rows, total }) => {
        const p = phase(s);
        return (
          <section key={s.id} className="mt-8">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-2 border-b-2 border-gray-900">
              <h2 className="text-18 font-bold text-gray-900">{s.name} <small className="text-13 font-normal text-gray-500">{s.year}</small></h2>
              <span className="text-13 text-gray-600">측정 기간 {period(s)}{fittingEnd(s) && !allPeriod ? " (종료일까지 집계)" : ""}</span>
              {p && <span className={`px-2 py-0.5 rounded-full text-11 font-semibold ${p.tone}`}>{p.label}</span>}
              <span className="ml-auto text-13 text-gray-700">예약 <b>{total.reserved}</b> · 출고 <b>{total.shipped}</b>{total.order > 0 && <b className="ml-1 text-red-600">· 발주 {total.order}</b>}</span>
            </header>
            {rows.length === 0 && <p className="mt-3 p-6 text-center text-14 text-gray-500 bg-white border border-gray-200 rounded-xl">이 학교에서 파는 품목이 없습니다.</p>}

            {/* 동복/하복 → 상의/하의(사이즈 체계가 달라 표를 나눈다). 여러 품목을 사이즈로 더한 합계는 의미가 없어 품목별 합계만 둔다. */}
            {(["WINTER", "SUMMER"] as Season[]).flatMap((season) => (["TOP", "BOTTOM"] as GarmentPart[]).map((part) => {
              const group = rows.filter((r) => r.pattern.season === season && r.pattern.part === part);
              if (group.length === 0) return null;
              const sizes = [...new Set(group.flatMap((r) => [...r.stock.keys()]))].sort(bySize);
              return (
                <div key={`${season}-${part}`} className="mt-4">
                  <h3 className="mb-2 text-15 font-semibold text-gray-800">{seasonLabel[season]} · {partLabel[part]} <small className="text-12 font-normal text-gray-500">{group.length}개 품목</small></h3>
                  <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                    <table className="w-full border-collapse text-13">
                      <thead className="bg-gray-100 text-gray-700">
                        <tr>
                          <th className="sticky left-0 z-10 p-3 text-left font-semibold bg-gray-100 border-b border-gray-200 whitespace-nowrap">품목</th>
                          {sizes.map((size) => <th key={size} className="p-3 min-w-20 font-semibold border-b border-l border-gray-200">{size}</th>)}
                          <th className="p-3 min-w-20 font-semibold border-b border-l border-gray-200">품목 합계</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.map((r) => (
                          <tr key={r.id}>
                            <th className="sticky left-0 z-10 p-3 text-left font-normal bg-white border-b border-gray-100 whitespace-nowrap">
                              <Link href={`/admin/catalog/products/${r.id}`} className="font-semibold text-primary-600 hover:underline">{r.name}</Link>
                              <small className="block text-11 text-gray-500">{genderLabel[r.pattern.gender]}</small>
                            </th>
                            {sizes.map((size) => <Cell key={size} count={r.stock.get(size)} />)}
                            <Cell count={sum([...r.stock.values()])} strong />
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
    </>
  );
}
