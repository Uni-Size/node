import { describe, expect, it } from "vitest";
import { fittingEnd, inFittingPeriod } from "./school-filter";

describe("측정 기간 기준 주문", () => {
  it("종료일은 그날 끝까지", () =>
    expect(fittingEnd({ fittingEndsAt: new Date("2027-02-10T00:00:00Z") })?.toISOString()).toBe("2027-02-10T23:59:59.999Z"));
  it("학교마다 자기 시작일~종료일로 자르고, 빈 쪽은 열어 둔다", () =>
    expect(inFittingPeriod([
      { id: "a", fittingStartsAt: new Date("2027-02-01T00:00:00Z"), fittingEndsAt: new Date("2027-02-10T00:00:00Z") },
      { id: "b", fittingStartsAt: null, fittingEndsAt: new Date("2027-02-10T00:00:00Z") },
      { id: "c", fittingStartsAt: null, fittingEndsAt: null },
    ])).toEqual({
      OR: [
        { student: { schoolId: "a" }, createdAt: { gte: new Date("2027-02-01T00:00:00Z"), lte: new Date("2027-02-10T23:59:59.999Z") } },
        { student: { schoolId: "b" }, createdAt: { lte: new Date("2027-02-10T23:59:59.999Z") } },
        { student: { schoolId: "c" } },
      ],
    }));
});
