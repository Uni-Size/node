import { describe, expect, it } from "vitest";
import { itemStatus, periodOf, periodQuery, periodScope } from "./stock-report";

describe("예약 현황 집계 기간", () => {
  const school = { id: "s1", name: "서울중", year: 2027, fittingStartsAt: null, fittingEndsAt: new Date("2026-12-20T00:00:00Z") };
  it("기본은 측정 기간(학교별 조건)", () => {
    expect(periodOf({}).mode).toBe("fitting");
    expect(periodScope(periodOf({}), [school])).toHaveProperty("OR");
  });
  it("전체 기간은 조건 없음", () => expect(periodScope(periodOf({ period: "all" }), [school])).toEqual({}));
  it("직접 설정: 시작일 0시 ~ 끝날 끝까지, 한쪽만 있어도 된다", () => {
    const p = periodOf({ period: "custom", from: "2026-12-01", to: "2026-12-15" });
    expect(periodScope(p, [school])).toEqual({ createdAt: { gte: new Date("2026-12-01T00:00:00"), lte: new Date("2026-12-15T23:59:59.999") } });
    expect(periodScope(periodOf({ period: "custom", to: "2026-12-15" }), [school])).toEqual({ createdAt: { lte: new Date("2026-12-15T23:59:59.999") } });
    expect(periodQuery(p)).toEqual({ period: "custom", from: "2026-12-01", to: "2026-12-15" });
  });
  it("날짜가 없거나 잘못되면 기본으로", () => {
    expect(periodOf({ period: "custom" }).mode).toBe("fitting");
    expect(periodOf({ period: "custom", from: "12/01" }).mode).toBe("fitting");
    expect(periodOf({ from: "2026-12-01" }).mode).toBe("custom");
    expect(periodOf({ period: "all", from: "2026-12-01" }).mode).toBe("all");
  });
});

describe("학생 목록 상태", () => {
  const base = { quantity: 2, receivedQty: 0, stock: "IN_STORE", orderStatus: "APPROVED" };
  it("다 받으면 다 받음", () => expect(itemStatus({ ...base, receivedQty: 2, stock: "RESERVED" })).toBe("done"));
  it("매장에 없다고 표시된 예약은 입고 대기", () => expect(itemStatus({ ...base, stock: "RESERVED" })).toBe("waiting"));
  it("일부만 받았어도 남으면 받을 예정", () => expect(itemStatus({ ...base, receivedQty: 1 })).toBe("reserved"));
});
