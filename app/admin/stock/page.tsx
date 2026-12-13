import Link from "next/link";
import type { GarmentPart, Season } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  bySize,
  genderLabel,
  partLabel,
  seasonLabel,
} from "@/lib/presentation";
import { fittingEnded, loadSchoolFilter, untilFittingEnd } from "@/lib/school-filter";
import { ApiForm } from "@/components/api-form";
import { SchoolFilter } from "@/components/school-filter";
import { RESERVED_STATUSES, selectClass } from "@/lib/presentation";

export const dynamic = "force-dynamic";

// 예약 = 승인됐지만 아직 받아가지 않은 수량, 출고 = 받아간 수량,
// 발주 = 그중 스태프가 매장에 없다고(예약·입고 대기) 표시한 수량 + 측정 종료일이 지난 학교의 확인 전 수량(unchecked, 따로 표시).
// 추가 발주할 양이고, 입고 처리하면 빠진다. 재고를 세지는 않는다.
type Count = { reserved: number; shipped: number; order: number; unchecked: number };
const zero: Count = { reserved: 0, shipped: 0, order: 0, unchecked: 0 };
const sum = (list: Count[]) =>
  list.reduce((t, c) => ({ reserved: t.reserved + c.reserved, shipped: t.shipped + c.shipped, order: t.order + c.order, unchecked: t.unchecked + c.unchecked }), zero);
const orderTotal = (c: Count) => c.order + c.unchecked;

const td = "p-0 text-center border-b border-l border-gray-100";
function Cell({ count }: { count?: Count }) {
  if (!count) return <td className={`${td} text-gray-300`}><div className="flex items-center justify-center h-14">·</div></td>;
  return (
    <td className={`${td} ${count.reserved > 0 ? "text-gray-900" : "text-gray-400"}`}>
      <div className="flex flex-col items-center justify-center min-h-14 py-1 px-2">
        <b className="text-15 font-bold">{count.reserved}</b>
        <small className="text-11 opacity-75 whitespace-nowrap">출고 {count.shipped}</small>
        {orderTotal(count) > 0 && <small className="text-11 font-semibold text-red-600 whitespace-nowrap">발주 {orderTotal(count)}</small>}
        {count.unchecked > 0 && <small className="text-10 text-orange-600 whitespace-nowrap">확인 전 {count.unchecked} 포함</small>}
      </div>
    </td>
  );
}

export default async function ReservationPage({
  searchParams,
}: {
  searchParams: Promise<{ school?: string; period?: string }>;
}) {
  const params = await searchParams;
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  // 기본은 측정 종료일까지 들어온 주문만(발주 취합 기준). ?period=all 이면 종료일 이후 주문도 센다.
  const allPeriod = params.period === "all";
  const cutoff = untilFittingEnd(school ? [school] : schools);
  const scope = { ...(schoolId && { student: { schoolId } }), ...(!allPeriod && cutoff) };
  const periodHref = (all: boolean) => `?${new URLSearchParams({ ...(schoolId && { school: schoolId }), ...(all && { period: "all" }) })}`;
  // 측정 종료일이 지난 학교는 확인 전 품목도 발주로 센다
  const endedIds = (school ? [school] : schools).filter((s) => fittingEnded(s)).map((s) => s.id);
  const [products, counts, waiting, unchecked, lateOrders] = await Promise.all([
    prisma.product.findMany({
      where: schoolId ? { schools: { some: { schoolId } } } : undefined,
      orderBy: { name: "asc" },
      include: {
        pattern: { select: { part: true, gender: true, season: true } },
        skus: {
          select: { id: true, size: true },
        },
      },
    }),
    // 수령 완료 주문은 받은 수량 = 주문 수량이라 예약 0, 출고만 남는다
    prisma.orderItem.groupBy({
      by: ["skuId"],
      where: { order: { status: { in: [...RESERVED_STATUSES, "RECEIVED"] }, ...scope } },
      _sum: { quantity: true, receivedQty: true },
    }),
    prisma.orderItem.groupBy({
      by: ["skuId"],
      where: { stock: "RESERVED", order: { status: { in: [...RESERVED_STATUSES] }, ...scope } },
      _sum: { quantity: true, receivedQty: true },
    }),
    prisma.orderItem.groupBy({
      by: ["skuId"],
      where: { stock: "UNCHECKED", order: { status: { in: [...RESERVED_STATUSES] }, AND: [scope, { student: { schoolId: { in: endedIds } } }] } },
      _sum: { quantity: true, receivedQty: true },
    }),
    // 종료일 이후 들어와 위 집계에서 빠진 주문 수
    prisma.order.count({
      where: { status: { in: [...RESERVED_STATUSES, "RECEIVED"] }, ...(schoolId && { student: { schoolId } }), NOT: cutoff },
    }),
  ]);
  const left = (c: { _sum: { quantity: number | null; receivedQty: number | null } }) => (c._sum.quantity ?? 0) - (c._sum.receivedQty ?? 0);
  const toOrder = new Map(waiting.map((c) => [c.skuId, left(c)]));
  const toCheck = new Map(unchecked.map((c) => [c.skuId, left(c)]));
  const bySku = new Map(counts.map((c) => [c.skuId, { reserved: left(c), shipped: c._sum.receivedQty ?? 0, order: toOrder.get(c.skuId) ?? 0, unchecked: toCheck.get(c.skuId) ?? 0 }]));

  const rows = products.map((p) => ({
    ...p,
    stock: new Map(p.skus.map((s) => [s.size, bySku.get(s.id) ?? zero])),
  }));
  // 일괄 입고 선택지: 발주 수량이 있는 사이즈만
  const receivable = products.flatMap((p) =>
    p.skus.flatMap((s) => {
      const c = bySku.get(s.id);
      return c && orderTotal(c) > 0 ? [{ id: s.id, label: `${p.name} ${s.size} — 발주 ${orderTotal(c)}`, size: s.size, name: p.name }] : [];
    }),
  ).sort((a, b) => a.name.localeCompare(b.name) || bySize(a.size, b.size));

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">
          예약 현황
        </h1>
        <p className="mt-1 text-13 text-gray-500">
          품목 × 사이즈별 <b>예약 수량</b>입니다. 승인됐지만 아직 받아가지 않은 수량이고, 칸 아래 숫자는 이미 받아간 <b>출고</b> 수량, 빨간 <b>발주</b>는 매장에 없어 입고를 기다리는(추가 발주할) 수량입니다.
          측정 종료일이 지난 학교는 아직 <b>확인 전</b>인 품목도 발주에 넣고 따로 표시합니다.
        </p>
      </header>

      <section className="flex flex-wrap items-end justify-between gap-3 mt-7">
        <SchoolFilter schools={schools} value={schoolId} />
        <nav className="flex gap-1 text-13" aria-label="집계 기간">
          {[false, true].map((all) => (
            <Link
              key={String(all)}
              href={periodHref(all)}
              aria-current={all === allPeriod ? "page" : undefined}
              className={`px-3 py-1.5 rounded-lg border ${all === allPeriod ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200"}`}
            >
              {all ? "전체 기간" : "측정 종료일까지"}
            </Link>
          ))}
        </nav>
      </section>
      <p className="mt-2 text-12 text-gray-500">
        {school
          ? `측정 기간 ${school.fittingStartsAt?.toLocaleDateString("ko-KR") ?? "-"} ~ ${school.fittingEndsAt?.toLocaleDateString("ko-KR") ?? "미정(전부 집계)"}`
          : "전체 학교: 학교마다 자기 측정 종료일로 자릅니다."}
        {lateOrders > 0 && (allPeriod ? ` · 측정 종료일 이후 주문 ${lateOrders}건 포함` : ` · 측정 종료일 이후 주문 ${lateOrders}건 제외`)}
      </p>

      {receivable.length > 0 && (
        <div className="mt-5 max-w-xl">
          <ApiForm url="/api/stock/receive" title="사이즈별 일괄 입고" submitLabel="입고 처리">
            <p className="text-12 text-gray-500">
              들어온 개수만큼 예약 품목부터, 그다음 확인 전 품목을 오래된 주문 순으로 입고(재고 있음) 처리합니다.
              {school ? ` ${school.name} 주문만 처리합니다.` : " 전체 학교 주문을 처리합니다."} 주문 한 줄은 통째로만 입고합니다.
            </p>
            <input type="hidden" name="schoolId" value={schoolId ?? ""} />
            <div className="flex gap-2">
              <select name="skuId" required defaultValue="" className={selectClass} aria-label="입고할 사이즈">
                <option value="" disabled>품목·사이즈 선택</option>
                {receivable.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <input name="quantity" type="number" min={1} max={1000} required placeholder="개수" aria-label="입고 개수" className={`${selectClass} w-24!`} />
            </div>
          </ApiForm>
        </div>
      )}

      {/* 1차: 동복/하복, 2차: 상의/하의(사이즈 체계가 달라 표를 나눈다) */}
      {(["WINTER", "SUMMER"] as Season[]).map((season) => {
        const seasonRows = rows.filter((r) => r.pattern.season === season);
        return (
          <section key={season} className="mt-8">
            <h2 className="mb-3 pb-2 text-18 font-bold text-gray-900 border-b border-gray-200">
              {seasonLabel[season]}{" "}
              <small className="text-12 font-normal text-gray-500">
                {seasonRows.length}개 품목
              </small>
            </h2>
            {seasonRows.length === 0 && (
              <p className="p-8 text-center text-14 text-gray-500 bg-white border border-gray-200 rounded-xl">
                {seasonLabel[season]} 품목이 없습니다.
              </p>
            )}
            {(["TOP", "BOTTOM"] as GarmentPart[]).map((part) => {
              const group = seasonRows.filter((r) => r.pattern.part === part);
              if (group.length === 0) return null;
              const sizes = [
                ...new Set(group.flatMap((r) => [...r.stock.keys()])),
              ].sort(bySize);
              return (
                <div key={part} className="mt-4">
                  <h3 className="mb-2 text-15 font-semibold text-gray-800">
                    {partLabel[part]}{" "}
                    <small className="text-12 font-normal text-gray-500">
                      {group.length}개 품목
                    </small>
                  </h3>
                  <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                    <table className="w-full border-collapse text-13">
                      <thead className="bg-gray-100 text-gray-700">
                        <tr>
                          <th className="sticky left-0 z-10 p-3 text-left font-semibold bg-gray-100 border-b border-gray-200 whitespace-nowrap">
                            품목
                          </th>
                          {sizes.map((size) => (
                            <th
                              key={size}
                              className="p-3 min-w-18 font-semibold border-b border-l border-gray-200"
                            >
                              {size}
                            </th>
                          ))}
                          <th className="p-3 min-w-18 font-semibold border-b border-l border-gray-200">
                            합계
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.map((r) => (
                          <tr key={r.id}>
                            <th className="sticky left-0 z-10 p-3 text-left font-normal bg-white border-b border-gray-100 whitespace-nowrap">
                              <Link
                                href={`/admin/catalog/products/${r.id}`}
                                className="font-semibold text-primary-600 hover:underline"
                              >
                                {r.name}
                              </Link>
                              <small className="block text-11 text-gray-500">
                                {genderLabel[r.pattern.gender]}
                              </small>
                            </th>
                            {sizes.map((size) => (
                              <Cell key={size} count={r.stock.get(size)} />
                            ))}
                            <Cell count={sum([...r.stock.values()])} />
                          </tr>
                        ))}
                        <tr className="bg-gray-050">
                          <th className="sticky left-0 z-10 p-3 text-left font-semibold bg-gray-050 whitespace-nowrap">
                            사이즈 합계
                          </th>
                          {sizes.map((size) => (
                            <Cell
                              key={size}
                              count={sum(
                                group.flatMap((r) => r.stock.get(size) ?? []),
                              )}
                            />
                          ))}
                          <Cell
                            count={sum(
                              group.flatMap((r) => [...r.stock.values()]),
                            )}
                          />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
    </>
  );
}
