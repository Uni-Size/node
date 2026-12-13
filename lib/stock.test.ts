import { describe, expect, it } from "vitest";
import { allocate } from "./stock";

describe("일괄 입고 배분", () => {
  const items = [{ id: "a", quantity: 1 }, { id: "b", quantity: 2 }, { id: "c", quantity: 1 }];
  it("전체 입고", () => expect(allocate(items, 4)).toEqual({ picked: items, left: 0 }));
  it("일부 입고는 앞 주문부터", () => expect(allocate(items, 1).picked.map((i) => i.id)).toEqual(["a"]));
  it("줄 수량이 남은 개수보다 크면 건너뛰고 뒤 주문을 채운다", () =>
    expect(allocate(items, 2)).toEqual({ picked: [items[0], items[2]], left: 0 }));
  it("대기보다 많이 들어오면 남는다", () => expect(allocate(items, 6).left).toBe(2));
});
