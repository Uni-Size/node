import type { GarmentPart, PatternGender, Prisma, Season } from "@prisma/client";
import { prisma } from "./prisma";
import { byProduct, bySize, RESERVED_STATUSES } from "./presentation";
import { fittingEnd, inFittingPeriod } from "./school-filter";

// 예약 현황(화면·엑셀 다운로드·학생 목록이 같이 쓴다): 학교 × 품목 × 사이즈별로 전체 학생이 주문한 수량.
// 예약 = 승인됐지만 아직 받아가지 않은 수량, 출고 = 받아간 수량,
// 발주 = 예약 중 스태프가 매장에 없다고(예약·입고 대기) 표시한 수량 — 추가 발주할 양. 재고를 세지는 않는다.
export type Count = { reserved: number; shipped: number; order: number };
export const zero: Count = { reserved: 0, shipped: 0, order: 0 };
export const sumCounts = (list: Count[]) => list.reduce((t, c) => ({ reserved: t.reserved + c.reserved, shipped: t.shipped + c.shipped, order: t.order + c.order }), zero);
export const COUNTED_STATUSES = [...RESERVED_STATUSES, "RECEIVED"] as const;

type School = { id: string; name: string; year: number; fittingStartsAt: Date | null; fittingEndsAt: Date | null };

// 집계 기간: 기본은 학교마다 자기 측정 기간(시작일 ~ 종료일) 안에 들어온 주문(발주 취합 기준).
// all = 전체 기간, custom = 관리자가 고른 주문일 범위(from·to는 YYYY-MM-DD, 둘 중 하나만 있어도 된다. to는 그날 끝까지).
// 날짜가 있으면 period 값이 없어도 custom으로 본다(검색 폼에서 날짜만 넣고 검색해도 되게).
export type PeriodParams = { period?: string; from?: string; to?: string };
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function periodOf(p: PeriodParams) {
  if (p.period === "all") return { mode: "all" as const };
  if (isDate(p.from) || isDate(p.to)) return { mode: "custom" as const, from: isDate(p.from) ? p.from : undefined, to: isDate(p.to) ? p.to : undefined };
  return { mode: "fitting" as const };
}
export type Period = ReturnType<typeof periodOf>;
export function periodScope(period: Period, schools: School[]): Prisma.OrderWhereInput {
  if (period.mode === "all") return {};
  if (period.mode === "fitting") return inFittingPeriod(schools);
  return { createdAt: { ...(period.from && { gte: new Date(`${period.from}T00:00:00`) }), ...(period.to && { lte: new Date(`${period.to}T23:59:59.999`) }) } };
}
export const periodQuery = (period: Period) =>
  period.mode === "all" ? { period: "all" } : period.mode === "custom" ? { period: "custom", ...(period.from && { from: period.from }), ...(period.to && { to: period.to }) } : {};

// people = 그 칸을 주문한 학생 수(명단은 칸을 눌렀을 때 loadStockStudents로 따로 불러온다 — 한 칸에 100명까지 있을 수 있어서)
export type ReportRow = { id: string; name: string; gender: PatternGender; season: Season; part: GarmentPart; sizes: { skuId: string; size: string; count: Count; people: number }[] };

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
      select: { skuId: true, quantity: true, receivedQty: true, stock: true, order: { select: { status: true, studentId: true, student: { select: { schoolId: true } } } } },
    }),
    // 기간 밖이라 집계에서 빠진 주문 수
    period.mode === "all" ? 0 : prisma.order.count({ where: { status: { in: [...COUNTED_STATUSES] }, student: { schoolId: { in: shown.map((s) => s.id) } }, NOT: periodScope(period, shown) } }),
  ]);

  // 수령 완료 주문은 받은 수량 = 주문 수량이라 예약 0, 출고만 남는다
  const counts = new Map<string, Count>();
  const people = new Map<string, Set<string>>();
  for (const i of items) {
    const key = `${i.order.student.schoolId}:${i.skuId}`;
    const c = counts.get(key) ?? zero;
    const left = i.quantity - i.receivedQty;
    const waiting = itemStatus({ ...i, orderStatus: i.order.status }) === "waiting" ? left : 0;
    counts.set(key, { reserved: c.reserved + left, shipped: c.shipped + i.receivedQty, order: c.order + waiting });
    people.set(key, (people.get(key) ?? new Set()).add(i.order.studentId));
  }

  const sections = shown.map((school) => {
    const rows: ReportRow[] = sold.filter((sp) => sp.schoolId === school.id).sort((a, b) => byProduct(a.product, b.product)).map(({ product: p }) => ({
      id: p.id, name: p.name, gender: p.pattern.gender, season: p.pattern.season, part: p.pattern.part,
      sizes: p.skus.toSorted((a, b) => bySize(a.size, b.size)).map((k) => ({ skuId: k.id, size: k.size, count: counts.get(`${school.id}:${k.id}`) ?? zero, people: people.get(`${school.id}:${k.id}`)?.size ?? 0 })),
    }));
    return { school, rows, total: sumCounts(rows.flatMap((r) => r.sizes.map((s) => s.count))) };
  });
  return { sections, outside };
}

// 주문 줄 하나의 상태: 다 받음 / 입고 대기(매장에 없어 발주할 것) / 받을 예정(매장에 있음)
export type ItemStatus = "done" | "waiting" | "reserved";
export function itemStatus(i: { quantity: number; receivedQty: number; stock: string; orderStatus: string }): ItemStatus {
  if (i.receivedQty >= i.quantity) return "done";
  return i.stock === "RESERVED" && (RESERVED_STATUSES as readonly string[]).includes(i.orderStatus) ? "waiting" : "reserved";
}
const STATUS_ORDER: Record<ItemStatus, number> = { waiting: 0, reserved: 1, done: 2 };

// 칸을 눌렀을 때: 이 학교에서 이 SKU를 주문한 학생 전부(상태별로 거를 수 있게 상태를 붙인다). 입고 대기 → 받을 예정 → 다 받음, 그 안은 최신 주문 순.
export async function loadStockStudents(school: School, skuId: string, period: Period) {
  const items = await prisma.orderItem.findMany({
    where: { skuId, order: { status: { in: [...COUNTED_STATUSES] }, student: { schoolId: school.id }, ...periodScope(period, [school]) } },
    select: { quantity: true, receivedQty: true, stock: true, order: { select: { id: true, orderNumber: true, status: true, createdAt: true, receivedAt: true, student: { select: { name: true, guardianPhone: true } }, receipts: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 } } } },
    orderBy: { order: { createdAt: "desc" } },
  });
  return items
    .map((i) => ({ ...i.order, qty: i.quantity, received: i.receivedQty, status: itemStatus({ ...i, orderStatus: i.order.status }), handedAt: i.order.receipts[0]?.createdAt ?? i.order.receivedAt }))
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
}

export const fittingNote = (s: School) => (s.fittingStartsAt || fittingEnd(s) ? "기간 안 주문만 집계" : "기간 미정 · 전부 집계");

// 엑셀(학교별 시트)용: 학교·SKU 칸마다 예약·출고 학생 이름과 수량. 한 줄이 일부 수령이면 양쪽에 나뉘어 들어간다.
export type NameQty = { name: string; qty: number };
export type CellNames = { reserved: NameQty[]; shipped: NameQty[] };
export async function loadStockNames(shown: School[], period: Period) {
  const items = await prisma.orderItem.findMany({
    where: { order: { status: { in: [...COUNTED_STATUSES] }, student: { schoolId: { in: shown.map((s) => s.id) } }, ...periodScope(period, shown) } },
    select: { skuId: true, quantity: true, receivedQty: true, order: { select: { student: { select: { name: true, schoolId: true } } } } },
  });
  const map = new Map<string, CellNames>();
  for (const i of items) {
    const key = `${i.order.student.schoolId}:${i.skuId}`;
    const c = map.get(key) ?? { reserved: [], shipped: [] };
    const name = i.order.student.name;
    if (i.quantity > i.receivedQty) c.reserved.push({ name, qty: i.quantity - i.receivedQty });
    if (i.receivedQty > 0) c.shipped.push({ name, qty: i.receivedQty });
    map.set(key, c);
  }
  for (const c of map.values()) for (const list of [c.reserved, c.shipped]) list.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return map;
}
