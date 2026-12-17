import { describe, expect, it } from "vitest";
import { activeStudentFilters, studentSearchWhere } from "./student-search";

describe("studentSearchWhere", () => {
  it("조건이 없으면 전체", () => expect(studentSearchWhere({ q: " ", school: "" })).toEqual({}));

  it("단어마다 어느 칸에든 걸리고, 모든 단어를 만족해야 한다", () => {
    const where = studentSearchWhere({ q: "김 세광" });
    expect(where.AND).toHaveLength(2);
    expect(JSON.stringify(where)).toContain('"contains":"김"');
  });

  it("하이픈 섞인 연락처도 숫자로 찾는다", () => {
    const s = JSON.stringify(studentSearchWhere({ q: "4810-2606" }));
    expect(s).toContain('"guardianPhone":{"contains":"48102606"}');
  });

  it("짧은 숫자는 연락처로 찾지 않고, 숫자는 입학 연도·키·몸무게와 맞춰 본다", () => {
    const s = JSON.stringify(studentSearchWhere({ q: "50" }));
    expect(s).not.toContain("guardianPhone");
    expect(s).toContain('"weightKg":50');
  });

  it("성별 단어", () => expect(JSON.stringify(studentSearchWhere({ q: "여" }))).toContain('"gender":"여"'));

  it("조건 필터", () => {
    expect(studentSearchWhere({ school: "s1", year: "2027", grade: "1", gender: "남" })).toEqual({
      AND: [{ schoolId: "s1" }, { admissionYear: 2027 }, { admissionGrade: 1 }, { gender: "남" }],
    });
  });

  it("상태", () => {
    expect(studentSearchWhere({ status: "waiting" })).toEqual({ AND: [{ admittedAt: null }] });
    expect(studentSearchWhere({ status: "ordered" })).toEqual({ AND: [{ orders: { some: { status: { not: "CANCELLED" } } } }] });
  });

  it("수령 상태", () => {
    expect(studentSearchWhere({ receive: "done" })).toEqual({ AND: [{ orders: { some: { status: { not: "CANCELLED" } }, none: { status: { notIn: ["RECEIVED", "CANCELLED"] } } } }] });
    expect(studentSearchWhere({ receive: "none" })).toEqual({ AND: [{ orders: { some: { status: { not: "CANCELLED" } }, none: { status: { in: ["PARTIALLY_RECEIVED", "RECEIVED"] } } } }] });
    expect(JSON.stringify(studentSearchWhere({ receive: "partial" }))).toContain("PARTIALLY_RECEIVED");
    expect(studentSearchWhere({ receive: "x" })).toEqual({});
  });

  it("택배 신청", () => {
    expect(JSON.stringify(studentSearchWhere({ delivery: "yes" }))).toContain('"some":{"status":{"not":"CANCELLED"},"items":{"some":{"fulfillment":"DELIVERY"}}}');
    expect(JSON.stringify(studentSearchWhere({ delivery: "no" }))).toContain('"none":{"status":{"not":"CANCELLED"},"items"');
    expect(activeStudentFilters({ receive: "done", delivery: "yes" })).toBe(2);
  });

  it("등록일은 끝 날짜 하루 전체를 포함한다(한국 시간)", () => {
    expect(studentSearchWhere({ from: "2026-12-13", to: "2026-12-13" })).toEqual({
      AND: [{ createdAt: { gte: new Date("2026-12-12T15:00:00Z"), lt: new Date("2026-12-13T15:00:00Z") } }],
    });
  });

  it("잘못된 값은 무시한다", () => expect(studentSearchWhere({ gender: "x", year: "abc", from: "12/13" })).toEqual({}));

  it("걸린 조건 수", () => expect(activeStudentFilters({ q: "a", status: "waiting", to: "" })).toBe(2));
});
