import { describe, expect, it } from "vitest";
import { inQueue, matchQuery, QUEUE_FILTERS } from "./staff-queue";

const item = (over = {}) => ({ fulfillment: "PICKUP" as "PICKUP" | "DELIVERY", quantity: 1, receivedQty: 0, supportedQty: 0, unitPrice: 10000, stock: "IN_STOCK" as const, alteration: "NOT_REQUIRED" as const, nameTag: "NOT_REQUIRED" as const, ...over });
const order = (over = {}) => ({ status: "APPROVED" as "APPROVED" | "PENDING_APPROVAL", items: [item()], payments: [] as { amount: number }[], ...over });

describe("inQueue", () => {
  it("결제 확인: 받을 돈이나 돌려줄 돈이 남았을 때만", () => {
    expect(inQueue("payment", order())).toBe(true);
    expect(inQueue("payment", order({ payments: [{ amount: 10000 }] }))).toBe(false);
    expect(inQueue("payment", order({ payments: [{ amount: 15000 }] }))).toBe(true);
  });

  it("수령·택배: 준비 끝났고 아직 안 받은 품목이 있을 때만", () => {
    expect(inQueue("handover", order())).toBe(true);
    expect(inQueue("handover", order({ items: [item({ receivedQty: 1 })] }))).toBe(false);
    expect(inQueue("handover", order({ items: [item({ stock: "RESERVED" })] }))).toBe(false);
    expect(inQueue("handover", order({ items: [item({ nameTag: "PENDING" })] }))).toBe(true); // 명찰도 막지 않는다
    expect(inQueue("handover", order({ items: [item({ alteration: "IN_PROGRESS" })] }))).toBe(true); // 수선은 막지 않는다
  });

  it("주문 확인 필터: 승인 대기와 (승인된) 재고 확인 전으로 나눈다", () => {
    const f = (key: string) => QUEUE_FILTERS.review.find((x) => x.key === key)!.test;
    expect(f("pending")(order({ status: "PENDING_APPROVAL" }))).toBe(true);
    expect(f("stock")(order({ status: "PENDING_APPROVAL" }))).toBe(false);
    expect(f("stock")(order())).toBe(true);
    // 누가 최근에 재고 확인 탭을 열었으면 '확인 중'으로 옮긴다
    const checking = { ...order(), checking: { name: "김스태프", at: new Date() } };
    expect(f("checking")(checking)).toBe(true);
    expect(f("stock")(checking)).toBe(false);
    expect(f("checking")(order())).toBe(false);
  });

  it("수령·택배 필터: 신청한 수령 방법(준비 상태와 무관)과 결제 여부로 나눈다", () => {
    const f = (key: string) => QUEUE_FILTERS.handover.find((x) => x.key === key)!.test;
    const parcel = order({ items: [item({ fulfillment: "DELIVERY" }), item({ stock: "RESERVED" })] });
    expect(f("delivery")(parcel)).toBe(true);
    expect(f("pickup")(parcel)).toBe(true); // 픽업 품목은 준비 전이어도 픽업 신청
    expect(f("pickup")(order({ items: [item({ fulfillment: "DELIVERY" })] }))).toBe(false);
    expect(f("unpaid")(parcel)).toBe(true);
    expect(f("paid")(order({ payments: [{ amount: 10000 }] }))).toBe(true);
  });
});

describe("matchQuery", () => {
  const o = { orderNumber: "UN-20261214-367909", student: { name: "김하늘", guardianPhone: "01048102606", school: { name: "산남중학교" } } };
  it("모든 단어가 어딘가에 걸려야 한다", () => {
    expect(matchQuery(o, "")).toBe(true);
    expect(matchQuery(o, "하늘 산남")).toBe(true);
    expect(matchQuery(o, "하늘 오창")).toBe(false);
    expect(matchQuery(o, "367909")).toBe(true);
    expect(matchQuery(o, "4810-2606")).toBe(true);
    expect(matchQuery(o, "un-2026")).toBe(true);
  });
});
