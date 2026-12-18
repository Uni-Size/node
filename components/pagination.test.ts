import { describe, expect, it } from "vitest";
import { pageHref, pageWindow, paginate } from "./pagination";

describe("pageWindow", () => {
  it("페이지가 적으면 전부", () => expect(pageWindow(2, 5)).toEqual([1, 2, 3, 4, 5]));
  it("가운데면 앞뒤를 …로 줄인다", () => expect(pageWindow(10, 30)).toEqual([1, null, 8, 9, 10, 11, 12, null, 30]));
  it("하나만 건너뛰면 번호를 그대로", () => expect(pageWindow(5, 30)).toEqual([1, 2, 3, 4, 5, 6, 7, null, 30]));
  it("끝 쪽", () => expect(pageWindow(30, 30)).toEqual([1, null, 28, 29, 30]));
});

describe("paginate", () => {
  it("범위를 벗어난 page는 끝 페이지로 맞춘다(검색으로 결과가 줄었을 때)", () => {
    const p = paginate("9", 45);
    expect([p.page, p.pages, p.skip]).toEqual([3, 3, 40]);
    expect(p.slice(Array.from({ length: 45 }, (_, i) => i))).toEqual([40, 41, 42, 43, 44]);
  });
  it("결과가 없어도 1페이지", () => expect(paginate(undefined, 0).pages).toBe(1));
});

describe("pageHref", () => {
  it("검색 조건은 유지하고 page만 바꾼다", () => {
    const href = pageHref("/admin/orders", { q: "김", school: "s1", page: "3", status: "" });
    expect(href(2)).toBe("/admin/orders?q=%EA%B9%80&school=s1&page=2");
    expect(href(1)).toBe("/admin/orders?q=%EA%B9%80&school=s1");
  });
});
