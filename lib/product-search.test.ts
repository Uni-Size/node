import { describe, expect, it } from "vitest";
import { activeFilters, productSearchWhere } from "./product-search";

describe("productSearchWhere", () => {
  it("조건이 없으면 전체", () => expect(productSearchWhere({ q: "  ", school: "" })).toEqual({}));

  it("단어마다 어느 칸에든 걸리고, 모든 단어를 만족해야 한다", () => {
    const where = productSearchWhere({ q: "세광  자켓" });
    expect(where.AND).toHaveLength(2);
    expect(JSON.stringify(where)).toContain('"contains":"세광"');
    expect(JSON.stringify(where)).toContain('"contains":"자켓"');
  });

  it("라벨 단어는 계절·부위·성별로도 찾는다", () => {
    const s = JSON.stringify(productSearchWhere({ q: "동복 하의 여" }));
    expect(s).toContain('"season":"WINTER"');
    expect(s).toContain('"part":"BOTTOM"');
    expect(s).toContain('"gender":"FEMALE"');
  });

  it("숫자는 가격·학년도와 정확히 맞춰 본다", () => {
    const s = JSON.stringify(productSearchWhere({ q: "84700" }));
    expect(s).toContain('"price":84700');
    expect(s).toContain('"year":84700');
  });

  it("학교·학년도·가격 범위는 같은 학교 연결에서 함께 맞아야 한다", () => {
    expect(productSearchWhere({ school: "s1", year: "2027", min: "40,000", max: "90000원" })).toEqual({
      AND: [{ schools: { some: { schoolId: "s1", school: { year: 2027 }, price: { gte: 40000, lte: 90000 } } } }],
    });
  });

  it("잘못된 값은 무시한다", () => {
    expect(productSearchWhere({ season: "SPRING", min: "abc", year: "-1" })).toEqual({});
  });

  it("패턴으로 거른다", () => {
    expect(productSearchWhere({ pattern: "p1" })).toEqual({ AND: [{ patternId: "p1" }] });
    expect(activeFilters({ pattern: "p1" })).toBe(1);
  });

  it("상태 조건", () => {
    expect(productSearchWhere({ status: "unassigned" })).toEqual({ AND: [{ schools: { none: {} } }] });
    expect(productSearchWhere({ status: "noSku" })).toEqual({ AND: [{ skus: { none: {} } }] });
    expect(productSearchWhere({ status: "supported", school: "s1" }).AND).toContainEqual({ schools: { some: { schoolId: "s1", supportedQty: { gt: 0 } } } });
  });

  it("걸린 조건 수", () => expect(activeFilters({ q: "a", school: "", min: "1" })).toBe(2));
});
