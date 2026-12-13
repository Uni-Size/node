import { describe, expect, it } from "vitest";
import { kstDay, type ReportOrder, summarizeOrders } from "./order-report";

const item = (name: string, size: string, quantity: number, supportedQty = 0, unitPrice = 10000, receivedQty = 0) =>
  ({ id: `${name}-${size}-${quantity}`, quantity, supportedQty, unitPrice, receivedQty, sku: { size, product: { name, category: "동복" } } });
const order = (id: string, status: ReportOrder["status"], createdAt: string, studentId: string, items: ReportOrder["items"], shippingFee = 0): ReportOrder => ({
  id, orderNumber: id, status, createdAt: new Date(createdAt), shippingFee,
  student: { id: studentId, name: studentId, gender: "MALE", heightCm: 160, weightKg: 50, school: { name: "서울중" } }, items,
});

describe("주문 리포트 집계", () => {
  const orders = [
    order("o1", "READY", "2026-12-14T01:00:00Z", "s1", [item("자켓", "95", 1, 1, 120000), item("셔츠", "95", 2, 1, 30000, 2)]),
    order("o2", "RECEIVED", "2026-12-14T16:00:00Z", "s2", [item("자켓", "100", 1, 0, 120000, 1)], 4000),
    order("o3", "CANCELLED", "2026-12-14T02:00:00Z", "s1", [item("자켓", "95", 3)]),
  ];
  const r = summarizeOrders(orders);

  it("합계는 취소를 빼고, 결제액 = (수량 - 지원) × 단가 + 택배비", () => {
    expect(r.total).toEqual({ orders: 2, students: 2, qty: 4, received: 3, amount: 30000 + 120000 + 4000 });
  });
  it("상태별에는 취소도 센다", () => {
    expect(r.byStatus).toContainEqual({ status: "CANCELLED", count: 1 });
  });
  it("날짜는 KST로 묶는다(UTC 16시 = 다음 날)", () => {
    expect(kstDay(new Date("2026-12-14T16:00:00Z"))).toBe("2026-12-15");
    expect(r.byDay.map((d) => [d.day, d.orders])).toEqual([["2026-12-14", 1], ["2026-12-15", 1]]);
  });
  it("제품별은 수량 많은 순, 사이즈별 수량까지", () => {
    expect(r.byProduct[0].name).toBe("자켓");
    expect(r.byProduct[0].qty).toBe(2);
    expect(Object.fromEntries(r.byProduct[0].sizes)).toEqual({ "95": 1, "100": 1 });
  });
  it("목록은 품목 한 줄씩, 최신 주문이 위로(취소 포함)", () => {
    expect(r.rows.map((x) => x.order.id)).toEqual(["o2", "o3", "o1", "o1"]);
  });
});
