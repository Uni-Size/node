import { describe, expect, it } from "vitest";
import { altered, paymentSummary, readyToHand, splitSupported, subtractUsed, visibleTo } from "./orders";
import { itemState } from "./presentation";

describe("나라 지원 수량 나누기", () => {
  const support = new Map([["jacket", 1]]);
  it("지원 한도까지만 지원, 나머지는 추가 구입", () => {
    expect(splitSupported([{ productId: "jacket", quantity: 3 }], support)[0].supportedQty).toBe(1);
    expect(splitSupported([{ productId: "shirt", quantity: 2 }], support)[0].supportedQty).toBe(0);
  });
  it("같은 품목이 여러 줄이면 한도를 나눠 쓴다", () =>
    expect(splitSupported([{ productId: "jacket", quantity: 1 }, { productId: "jacket", quantity: 1 }], support).map((i) => i.supportedQty)).toEqual([1, 0]));
});

describe("이미 쓴 지원 수량 빼기", () => {
  const support = new Map([["jacket", 1], ["skirt", 2]]);
  it("다시 주문하면 이미 쓴 만큼 지원이 줄어든다", () => {
    const left = subtractUsed(support, [{ productId: "jacket", supportedQty: 1 }, { productId: "skirt", supportedQty: 1 }]);
    expect(left.get("jacket")).toBe(0);
    expect(left.get("skirt")).toBe(1);
    expect(splitSupported([{ productId: "jacket", quantity: 1 }], left)[0].supportedQty).toBe(0);
  });
  it("0 아래로 내려가지 않는다", () => expect(subtractUsed(support, [{ productId: "jacket", supportedQty: 3 }]).get("jacket")).toBe(0));
});

describe("성별별 품목 카드", () => {
  it("공용은 모두, 남/여 품목은 해당 성별만, 기타 성별은 모두 본다", () => {
    expect(visibleTo("UNISEX", "남")).toBe(true);
    expect(visibleTo("FEMALE", "여")).toBe(true);
    expect(visibleTo("FEMALE", "남")).toBe(false);
    expect(visibleTo("MALE", "여")).toBe(false);
    expect(visibleTo("MALE", "기타")).toBe(true);
  });
});

describe("당일 넘겨줄 품목", () => {
  const item = { preparedQty: 2, receivedQty: 0, quantity: 2 };
  it("재고 배정 + 준비 완료 + 미수령만", () => {
    expect(readyToHand(item)).toBe(true);
    expect(readyToHand({ ...item, preparedQty: 1 })).toBe(false);
    expect(readyToHand({ ...item, receivedQty: 2 })).toBe(false);
  });
});

describe("주문 품목 준비 상태 표시", () => {
  const item = { quantity: 2, receivedQty: 0, preparedQty: 0, alteration: "NOT_REQUIRED" as const, stock: "UNCHECKED" as const };
  it("승인 전·취소는 표시 없음", () => {
    expect(itemState("PENDING_APPROVAL", item)).toBeNull();
    expect(itemState("CANCELLED", item)).toBeNull();
  });
  it("승인 후에는 재고 확인 상태", () => {
    expect(itemState("APPROVED", item)).toBe("확인 전");
    expect(itemState("PREPARING", { ...item, stock: "RESERVED" })).toBe("예약(입고 대기)");
  });
  it("수선이 재고보다, 준비 완료가 수선보다 먼저", () => {
    expect(itemState("PREPARING", { ...item, stock: "IN_STOCK", alteration: "IN_PROGRESS" })).toBe("수선 중");
    expect(itemState("READY", { ...item, preparedQty: 2, alteration: "DONE" })).toBe("준비 완료");
  });
  it("수령하면 출고", () => expect(itemState("RECEIVED", { ...item, receivedQty: 2 })).toBe("출고"));
});

describe("paymentSummary(결제 장부)", () => {
  type Stock = "UNCHECKED" | "IN_STOCK" | "RESERVED";
  const line = (o: Partial<{ quantity: number; supportedQty: number; unitPrice: number; stock: Stock }> = {}) => ({ quantity: 1, supportedQty: 0, unitPrice: 70000, stock: "IN_STOCK" as Stock, ...o });
  const order = (items: ReturnType<typeof line>[], payments: number[] = [], o: Partial<{ status: "APPROVED" | "PENDING_APPROVAL" | "CANCELLED"; shippingFee: number }> = {}) =>
    paymentSummary({ status: "APPROVED", shippingFee: 0, items, payments: payments.map((amount) => ({ amount })), ...o });
  it("전부 지원이면 결제 없음", () => expect(order([line({ supportedQty: 1, stock: "UNCHECKED" })]).state).toBe("NONE"));
  it("주문 확정 후에는 재고 확인 전에도 결제 대기", () => expect(order([line({ stock: "UNCHECKED" })]).state).toBe("AWAITING"));
  it("기존 승인 대기 주문은 결제 전", () => expect(order([line()], [], { status: "PENDING_APPROVAL" }).state).toBe("BEFORE"));
  it("모두 확인(예약 포함)됐으면 결제 대기, 택배비도 받는다", () => {
    expect(order([line(), line({ stock: "RESERVED" })], [], { shippingFee: 4000 })).toEqual({ total: 144000, paid: 0, balance: 144000, state: "AWAITING" });
  });
  it("다 냈으면 결제 완료", () => expect(order([line()], [70000]).state).toBe("PAID"));
  it("지원 품목도 명찰 묶음과 부착은 결제 금액에 더한다", () => {
    const item = { ...line({ supportedQty: 1 }), nameTagAttachmentQty: 1 };
    const order = { status: "APPROVED" as const, shippingFee: 0, nameTagBundleQty: 2, nameTagBundlePrice: 3500, items: [item], payments: [] };
    expect(paymentSummary(order)).toMatchObject({ total: 9000, state: "AWAITING" });
    expect(paymentSummary({ ...order, status: "CANCELLED", payments: [{ amount: 9000 }] })).toMatchObject({ balance: -9000, state: "REFUND" });
  });
  it("결제 후 품목을 더하면 차액만 결제 대기", () => expect(order([line({ quantity: 2 })], [70000])).toMatchObject({ balance: 70000, state: "AWAITING" }));
  it("결제 후 품목을 빼면 환불 필요, 환불을 기록하면 완료", () => {
    expect(order([line()], [140000])).toMatchObject({ balance: -70000, state: "REFUND" });
    expect(order([line()], [140000, -70000]).state).toBe("PAID");
  });
  it("취소한 주문은 낸 돈 전부 환불", () => expect(order([line()], [70000], { status: "CANCELLED" })).toMatchObject({ total: 0, balance: -70000, state: "REFUND" }));
});

describe("altered", () => {
  it("수선을 시작했거나 끝냈으면 교환·환불 불가, 대기는 가능", () => {
    expect(altered({ alteration: "IN_PROGRESS" })).toBe(true);
    expect(altered({ alteration: "DONE" })).toBe(true);
    expect(altered({ alteration: "PENDING" })).toBe(false);
    expect(altered({ alteration: "NOT_REQUIRED" })).toBe(false);
  });
});
