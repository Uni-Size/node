import { describe, expect, it } from "vitest";
import { altered, owesPayment, paymentState, readyToHand, splitSupported, subtractUsed, visibleTo } from "./orders";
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

describe("owesPayment", () => {
  it("지원분을 뺀 개수만큼 결제해야 끝난다", () => {
    expect(owesPayment({ quantity: 2, supportedQty: 1, paidQty: 0 })).toBe(true);
    expect(owesPayment({ quantity: 2, supportedQty: 1, paidQty: 1 })).toBe(false);
    expect(owesPayment({ quantity: 1, supportedQty: 1, paidQty: 0 })).toBe(false);
  });
});

describe("paymentState", () => {
  const line = (o: Partial<{ quantity: number; supportedQty: number; paidQty: number; stock: "UNCHECKED" | "IN_STOCK" | "RESERVED" }>) => ({ quantity: 1, supportedQty: 0, paidQty: 0, stock: "IN_STOCK" as const, ...o });
  it("전부 지원이면 결제 없음", () => expect(paymentState([line({ supportedQty: 1, stock: "UNCHECKED" })])).toBe("NONE"));
  it("확인 전 품목이 있으면 결제 전", () => expect(paymentState([line({}), line({ stock: "UNCHECKED", supportedQty: 1 })])).toBe("BEFORE"));
  it("모두 확인(예약 포함)됐고 낼 돈이 남으면 결제 대기", () => expect(paymentState([line({}), line({ stock: "RESERVED" })])).toBe("AWAITING"));
  it("다 냈으면 결제 완료(나중에 확인 전 품목이 생겨도 낼 돈이 없으면 완료)", () => expect(paymentState([line({ paidQty: 1 }), line({ supportedQty: 1, stock: "UNCHECKED" })])).toBe("PAID"));
});

describe("altered", () => {
  it("수선을 시작했거나 끝냈으면 교환·환불 불가, 대기는 가능", () => {
    expect(altered({ alteration: "IN_PROGRESS" })).toBe(true);
    expect(altered({ alteration: "DONE" })).toBe(true);
    expect(altered({ alteration: "PENDING" })).toBe(false);
    expect(altered({ alteration: "NOT_REQUIRED" })).toBe(false);
  });
});
