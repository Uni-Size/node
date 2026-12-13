import type { GarmentPart, PatternGender, Prisma, Season } from "@prisma/client";
import { prisma } from "./prisma";
import { byProduct, bySize, RESERVED_STATUSES } from "./presentation";
import { fittingEnd, untilFittingEnd } from "./school-filter";

// 예약 현황(화면·엑셀 다운로드·학생 목록이 같이 쓴다): 학교 × 품목 × 사이즈별로 전체 학생이 주문한 수량.
// 예약 = 승인됐지만 아직 받아가지 않은 수량, 출고 = 받아간 수량,
// 발주 = 예약 중 스태프가 매장에 없다고(예약·입고 대기) 표시한 수량 — 추가 발주할 양. 재고를 세지는 않는다.
export type Count = { reserved: number; shipped: number; order: number };
export const zero: Count = { reserved: 0, shipped: 0, order: 0 };
export const sumCounts = (list: Count[]) => list.reduce((t, c) => ({ reserved: t.reserved + c.reserved, shipped: t.shipped + c.shipped, order: t.order + c.order }), zero);
export const COUNTED_STATUSES = [...RESERVED_STATUSES, "RECEIVED"] as const;

type School = { id: string; name: string; year: number; fittingStartsAt: Date | null; fittingEndsAt: Date | null };

// 집계 기간: 기본은 학교마다 자기 측정 종료일까지 들어온 주문(발주 취합 기준).
// all = 전체 기간, custom = 관리자가 고른 주문일 범위(from·to는 YYYY-MM-DD, 둘 중 하나만 있어도 된다. to는 그날 끝까지).
export type PeriodParams = { period?: string; from?: string; to?: string };
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function periodOf(p: PeriodParams) {
  if (p.period === "all") return { mode: "all" as const };
  if (p.period === "custom" && (isDate(p.from) || isDate(p.to))) return { mode: "custom" as const, from: isDate(p.from) ? p.from : undefined, to: isDate(p.to) ? p.to : undefined };
  return { mode: "fitting" as const };
}
export type Period = ReturnType<typeof periodOf>;
export function periodScope(period: Period, schools: School[]): Prisma.OrderWhereInput {
  if (period.mode === "all") return {};
  if (period.mode === "fitting") return untilFittingEnd(schools);
  return { createdAt: { ...(period.from && { gte: new Date(`${period.from}T00:00:00`) }), ...(period.to && { lte: new Date(`${period.to}T23:59:59.999`) }) } };
}
export const periodQuery = (period: Period) =>
  period.mode === "all" ? { period: "all" } : period.mode === "custom" ? { period: "custom", ...(period.from && { from: period.from }), ...(period.to && { to: period.to }) } : {};

export type ReportRow = { id: string; name: string; gender: PatternGender; season: Season; part: GarmentPart; sizes: { skuId: string; size: string; count: Count }[] };

export async function loadStockReport(shown: School[], period: Period) {
  const scope = { student: { schoolId: { in: shown.map((s) => s.id) } }, ...periodScope(period, shown) };
  const [sold, items, outside] = await Promise.all([
    prisma.schoolProduct.findMany({
      where: { schoolId: { in: shown.map((s) => s.id) } },
      select: { schoolId: true, product: { select: { id: true, name: true, category: true, itemType: true, pattern: { select: { part: true, gender: true, season: true } }, skus: { select: { id: true, size: true } } } } },
    }),
    // ponytail: 주문 줄을 모두 불러와 학교·SKU별로 더한다(groupBy는 학생의 학교로 묶지 못함). 주문이 수만 줄이 되면 SQL GROUP BY로.
    prisma.orderItem.findMany({
      where: { order: { status: { in: [...COUNTED_STATUSES] }, ...scope } },
      select: { skuId: true, quantity: true, receivedQty: true, stock: true, order: { select: { status: true, student: { select: { schoolId: true } } } } },
    }),
    // 기간 밖이라 집계에서 빠진 주문 수
    period.mode === "all" ? 0 : prisma.order.count({ where: { status: { in: [...COUNTED_STATUSES] }, student: { schoolId: { in: shown.map((s) => s.id) } }, NOT: periodScope(period, shown) } }),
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

  const sections = shown.map((school) => {
    const rows: ReportRow[] = sold.filter((sp) => sp.schoolId === school.id).sort((a, b) => byProduct(a.product, b.product)).map(({ product: p }) => ({
      id: p.id, name: p.name, gender: p.pattern.gender, season: p.pattern.season, part: p.pattern.part,
      sizes: p.skus.toSorted((a, b) => bySize(a.size, b.size)).map((k) => ({ skuId: k.id, size: k.size, count: counts.get(`${school.id}:${k.id}`) ?? zero })),
    }));
    return { school, rows, total: sumCounts(rows.flatMap((r) => r.sizes.map((s) => s.count))) };
  });
  return { sections, outside };
}

// 칸을 눌렀을 때: 이 학교에서 이 SKU를 예약 중인(아직 안 받은) 학생 또는 받아간 학생
export async function loadStockStudents(school: School, skuId: string, kind: "reserved" | "shipped", period: Period) {
  const items = await prisma.orderItem.findMany({
    where: { skuId, order: { status: { in: [...COUNTED_STATUSES] }, student: { schoolId: school.id }, ...periodScope(period, [school]) } },
    select: { quantity: true, receivedQty: true, stock: true, order: { select: { id: true, orderNumber: true, createdAt: true, receivedAt: true, student: { select: { name: true, guardianPhone: true } }, receipts: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 } } } },
    orderBy: { order: { createdAt: "asc" } },
  });
  return items
    .map((i) => ({ ...i.order, qty: kind === "reserved" ? i.quantity - i.receivedQty : i.receivedQty, waiting: i.stock === "RESERVED", handedAt: i.order.receipts[0]?.createdAt ?? i.order.receivedAt }))
    .filter((r) => r.qty > 0);
}

export const fittingNote = (s: School) => (fittingEnd(s) ? "종료일까지 집계" : "종료일 미정 · 전부 집계");
