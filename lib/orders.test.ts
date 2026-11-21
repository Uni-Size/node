import { describe, expect, it } from "vitest";
import { splitSupported, suggestedPurchaseQuantity } from "./orders";

describe("발주 제안 수량", () => {
  it("가용재고와 미입고 발주를 한 번씩만 차감한다", () => {
    expect(suggestedPurchaseQuantity(6, 2, 0)).toBe(4);
    expect(suggestedPurchaseQuantity(6, 2, 1)).toBe(3);
  });
  it("초과 재고가 있으면 0이다", () => expect(suggestedPurchaseQuantity(3, 5, 1)).toBe(0));
});

describe("나라 지원 수량 나누기", () => {
  const support = new Map([["jacket", 1]]);
  it("지원 한도까지만 지원, 나머지는 추가 구입", () => {
    expect(splitSupported([{ productId: "jacket", quantity: 3 }], support)[0].supportedQty).toBe(1);
    expect(splitSupported([{ productId: "shirt", quantity: 2 }], support)[0].supportedQty).toBe(0);
  });
  it("같은 품목이 여러 줄이면 한도를 나눠 쓴다", () =>
    expect(splitSupported([{ productId: "jacket", quantity: 1 }, { productId: "jacket", quantity: 1 }], support).map((i) => i.supportedQty)).toEqual([1, 0]));
});
