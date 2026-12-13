import { describe, expect, it } from "vitest";
import { fittingEnd, untilFittingEnd } from "./school-filter";

describe("측정 종료일 기준 주문", () => {
  it("종료일은 그날 끝까지", () =>
    expect(fittingEnd({ fittingEndsAt: new Date("2027-02-10T00:00:00Z") })?.toISOString()).toBe("2027-02-10T23:59:59.999Z"));
  it("학교마다 자기 종료일로 자르고, 종료일 없는 학교는 전부", () =>
    expect(untilFittingEnd([
      { id: "a", fittingEndsAt: new Date("2027-02-10T00:00:00Z") },
      { id: "b", fittingEndsAt: null },
    ])).toEqual({
      OR: [
        { student: { schoolId: "a" }, createdAt: { lte: new Date("2027-02-10T23:59:59.999Z") } },
        { student: { schoolId: "b" } },
      ],
    }));
});
