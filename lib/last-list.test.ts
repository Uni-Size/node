import { beforeEach, expect, it, vi } from "vitest";
import { lastListHref, rememberList } from "./last-list";

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});

it("마지막으로 본 목록은 검색 조건을 붙여 돌려준다(팝업 파라미터는 뺀다)", () => {
  rememberList("/admin/catalog/products", "q=셔츠&page=2&edit=1");
  expect(new URL(lastListHref("/admin/catalog/products"), "http://x").searchParams.toString()).toBe(new URLSearchParams({ q: "셔츠", page: "2" }).toString());
});
it("다른 목록을 거쳤거나 본 적 없으면 조건 없이", () => {
  expect(lastListHref("/admin/orders")).toBe("/admin/orders");
  rememberList("/admin/orders", "q=김");
  rememberList("/admin/queue/review", "");
  expect(lastListHref("/admin/orders")).toBe("/admin/orders");
});
it("저장소를 못 쓰면 조건 없이", () => {
  vi.stubGlobal("sessionStorage", undefined);
  rememberList("/admin/orders", "q=김");
  expect(lastListHref("/admin/orders")).toBe("/admin/orders");
});
