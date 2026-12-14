import type { OrderStatus } from "@prisma/client";
import { nameTagAttachmentTotal, nameTagBundleTotal } from "./name-tags";
import { prisma } from "./prisma";
import { type Period, periodScope } from "./stock-report";

// 주문 리포트(화면·엑셀 다운로드가 같이 쓴다): 어떤 학생이 어떤 제품을 몇 개 주문했는지와 그 합계.
// 작성 중(DRAFT)은 주문이 아니라서 빼고, 취소는 목록·상태별에는 남기되 합계·추이·제품별에서는 뺀다.
type School = { id: string; name: string; year: number; fittingStartsAt: Date | null; fittingEndsAt: Date | null };
export type ReportOrder = {
  id: string; orderNumber: string; status: OrderStatus; createdAt: Date; shippingFee: number; nameTagBundleQty?: number; nameTagBundlePrice?: number;
  student: { id: string; name: string; gender: string; heightCm: number | null; weightKg: number | null; school: { name: string } };
  items: { id: string; quantity: number; supportedQty: number; unitPrice: number; receivedQty: number; nameTagAttachmentQty?: number; sku: { size: string; product: { name: string; category: string } } }[];
};

// 날짜는 매장 기준(KST)으로 묶는다. 서버 시간대와 상관없이 같은 날로 센다.
export const kstDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
export const paidQty = (i: { quantity: number; supportedQty: number }) => i.quantity - i.supportedQty;

export function summarizeOrders(orders: ReportOrder[]) {
  const counted = orders.filter((o) => o.status !== "CANCELLED");
  const amountOf = (o: ReportOrder) => o.items.reduce((n, i) => n + paidQty(i) * i.unitPrice + nameTagAttachmentTotal(i), o.shippingFee + nameTagBundleTotal(o));
  const qtyOf = (o: ReportOrder) => o.items.reduce((n, i) => n + i.quantity, 0);

  const total = {
    orders: counted.length,
    students: new Set(counted.map((o) => o.student.id)).size,
    qty: counted.reduce((n, o) => n + qtyOf(o), 0),
    received: counted.reduce((n, o) => n + o.items.reduce((m, i) => m + i.receivedQty, 0), 0),
    amount: counted.reduce((n, o) => n + amountOf(o), 0),
  };

  const byStatus = new Map<OrderStatus, number>();
  for (const o of orders) byStatus.set(o.status, (byStatus.get(o.status) ?? 0) + 1);

  const days = new Map<string, { day: string; orders: number; qty: number; amount: number }>();
  for (const o of counted) {
    const d = days.get(kstDay(o.createdAt)) ?? { day: kstDay(o.createdAt), orders: 0, qty: 0, amount: 0 };
    d.orders += 1; d.qty += qtyOf(o); d.amount += amountOf(o);
    days.set(d.day, d);
  }

  // 제품별: 사이즈마다 몇 개인지까지(발주 취합은 예약 현황 화면이 학교별로 더 자세히 보여 준다)
  const products = new Map<string, { name: string; category: string; qty: number; amount: number; sizes: Map<string, number> }>();
  for (const o of counted) for (const i of o.items) {
    const key = `${i.sku.product.category}|${i.sku.product.name}`;
    const p = products.get(key) ?? { name: i.sku.product.name, category: i.sku.product.category, qty: 0, amount: 0, sizes: new Map<string, number>() };
    p.qty += i.quantity; p.amount += paidQty(i) * i.unitPrice;
    p.sizes.set(i.sku.size, (p.sizes.get(i.sku.size) ?? 0) + i.quantity);
    products.set(key, p);
  }

  // 품목 한 줄 = 학생 · 제품 · 사이즈 · 수량. 최신 주문이 위로.
  const rows = [...orders].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .flatMap((o) => o.items.map((i) => ({ order: o, item: i })));

  return {
    total,
    byStatus: [...byStatus].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    byDay: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    byProduct: [...products.values()].sort((a, b) => b.qty - a.qty),
    rows,
  };
}

export async function loadOrderReport(schools: School[], period: Period) {
  const orders = await prisma.order.findMany({
    where: { status: { not: "DRAFT" }, student: { schoolId: { in: schools.map((s) => s.id) } }, AND: [periodScope(period, schools)] },
    select: {
      id: true, orderNumber: true, status: true, createdAt: true, shippingFee: true, nameTagBundleQty: true, nameTagBundlePrice: true,
      student: { select: { id: true, name: true, gender: true, heightCm: true, weightKg: true, school: { select: { name: true } } } },
      items: { select: { id: true, quantity: true, supportedQty: true, unitPrice: true, receivedQty: true, nameTagAttachmentQty: true, sku: { select: { size: true, product: { select: { name: true, category: true } } } } } },
    },
    orderBy: { createdAt: "asc" },
  });
  return summarizeOrders(orders);
}
