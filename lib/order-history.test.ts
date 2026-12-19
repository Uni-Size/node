import { describe, expect, it } from "vitest";
import { describeLog } from "./order-history";

describe("describeLog(변경 이력 글)", () => {
  const name = (id: string) => ({ a: "자켓 95" } as Record<string, string>)[id];
  it("수령은 품목 이름, 지워진 품목은 따로", () => expect(describeLog("ORDER_RECEIVED", { itemIds: ["a", "x"] }, name)).toBe("수령 · 자켓 95, 지워진 품목"));
  it("결제 금액·방법", () => expect(describeLog("ORDER_PAID", { amount: 12000, method: "카드" }, name)).toBe("결제 12,000원 · 카드"));
  it("수선·명찰 상태", () => expect(describeLog("WORK_UPDATED", { type: "nameTag", status: "DONE" }, name)).toBe("명찰 완료"));
  it("고정 라벨과 모르는 action", () => {
    expect(describeLog("ITEM_UNRECEIVED", null, name)).toBe("수령 취소");
    expect(describeLog("SOMETHING_NEW", null, name)).toBe("SOMETHING_NEW");
  });
});
