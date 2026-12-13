import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// 레이아웃의 redirect만으로는 page가 같이 렌더링돼 비로그인 응답에 화면 내용이 실려 나간다(lib/auth.ts staffPage 참고).
// middleware는 쿠키가 있는지만 보니 가짜 쿠키면 통과한다. 그래서 어드민 page마다 직접 세션을 확인해야 한다.
it("모든 어드민 page는 staffPage 또는 logStaffView로 로그인을 확인한다", () => {
  const pages = globSync("app/admin/**/page.tsx");
  expect(pages.length).toBeGreaterThan(0);
  expect(pages.filter((f) => !/\b(staffPage|logStaffView)\(/.test(readFileSync(f, "utf8")))).toEqual([]);
});
