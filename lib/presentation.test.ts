import { expect, it } from "vitest";
import { byProduct } from "./presentation";

it("품목을 상의 → 넥타이 → 리본 → 하의 → 체육복 순으로 정렬한다", () => {
  const product = (itemType: string, part: "TOP" | "BOTTOM", { name = itemType, category = "학생복", season = "WINTER" }: { name?: string; category?: string; season?: "WINTER" | "SUMMER" } = {}) =>
    ({ name, category, itemType, pattern: { part, season } });

  const sorted = [
    product("하의", "BOTTOM", { category: "체육복", name: "체육복 하의" }),
    product("바지", "BOTTOM"),
    product("리본", "TOP"),
    product("조끼", "TOP"),
    product("반고무줄바지", "BOTTOM"),
    product("상의", "TOP", { category: "체육복", name: "체육복 상의" }),
    product("셔츠", "TOP", { season: "SUMMER", name: "하복 셔츠" }),
    product("넥타이", "TOP"),
    product("셔츠", "TOP"),
    product("자켓", "TOP", { name: "자켓 여" }),
    product("자켓", "TOP", { name: "자켓 남" }),
  ].sort(byProduct).map(({ name }) => name);

  expect(sorted).toEqual([
    "셔츠", "조끼", "자켓 남", "자켓 여", "하복 셔츠", "넥타이", "리본",
    "바지", "반고무줄바지", "체육복 상의", "체육복 하의",
  ]);
});
