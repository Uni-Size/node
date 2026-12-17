import { describe, expect, it } from "vitest";
import { splitSupported, subtractUsed } from "./orders";
import { sharedPurchaseTargets, supportPolicy } from "./support-policy";

function item(productId: string, itemType: string, supportedQty: number, ...targets: string[]) {
  return { productId, product: { itemType }, supportedQty, exchangesTo: targets.map((toProductId) => ({ toProductId })) };
}

describe("바지·치마 공통 지원 한도", () => {
  it("양방향 교체 품목의 직접 수령·교체 수령을 합쳐 한 벌까지만 지원한다", () => {
    const policy = supportPolicy([item("pants", "바지", 2, "skirt"), item("skirt", "치마", 1, "pants")]);
    const items = ["skirt", "pants"].map((id) => ({ productId: policy.keyFor(id), quantity: 1 }));
    expect(splitSupported(items, policy.limits).map(({ supportedQty }) => supportedQty)).toEqual([1, 0]);
    const left = subtractUsed(policy.limits, [{ productId: policy.keyFor("pants"), supportedQty: 1 }]);
    expect(left.get(policy.keyFor("skirt"))).toBe(0);
  });

  it("교체 설정만으로 지원이 생기지 않고 다른 품목의 한도는 유지한다", () => {
    const policy = supportPolicy([
      item("pants", "바지", 0, "skirt"), item("skirt", "치마", 0, "pants"),
      item("shorts", "반바지", 2, "skirt"), item("jacket", "자켓", 3),
    ]);
    expect(policy.limits.get(policy.keyFor("skirt"))).toBe(0);
    expect(policy.limits.get(policy.keyFor("shorts"))).toBe(2);
    expect(policy.limits.get(policy.keyFor("jacket"))).toBe(3);
  });

  it("단방향이거나 서로 연결되지 않은 바지와 치마는 각 한도를 쓴다", () => {
    const policy = supportPolicy([
      item("pants", "바지", 2, "skirt"), item("skirt", "치마", 1),
      item("other-pants", "바지", 1, "other-skirt"), item("other-skirt", "치마", 0, "other-pants"),
    ]);
    expect([...policy.limits.values()]).toEqual([2, 1, 1]);
    expect(policy.keyFor("skirt")).not.toBe(policy.keyFor("pants"));
    expect(policy.keyFor("other-skirt")).toBe(policy.keyFor("other-pants"));
  });

  it("성별상 숨겨진 품목 중 양방향 교체 짝만 추가 구입할 수 있다(품목 종류와 무관)", () => {
    const products = [
      item("pants", "바지", 1, "skirt", "other-skirt", "shorts"),
      item("skirt", "치마", 1, "pants"),
      item("other-skirt", "치마", 1),
      item("shorts", "반바지", 1, "pants"),
    ];
    expect(sharedPurchaseTargets(products, new Set(["pants"]))).toEqual(new Set(["skirt", "shorts"]));
    expect(sharedPurchaseTargets(products, new Set(["skirt"]))).toEqual(new Set(["pants"]));
  });

  it("셔츠·블라우스도 맞교환을 걸면 한 묶음으로 세고, 지원 수량이 같으면 그대로 지원한다", () => {
    const policy = supportPolicy([item("shirt", "셔츠", 2, "blouse"), item("blouse", "블라우스", 2, "shirt")]);
    expect(policy.keyFor("shirt")).toBe(policy.keyFor("blouse"));
    expect(policy.limits.get(policy.keyFor("shirt"))).toBe(2);
    expect(sharedPurchaseTargets([item("shirt", "셔츠", 2, "blouse"), item("blouse", "블라우스", 2, "shirt")], new Set(["blouse"]))).toEqual(new Set(["shirt"]));
  });
});
