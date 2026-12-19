import { expect, it } from "vitest";
import { byProduct } from "./presentation";

it("학생복 → 생활복 → 체육복으로 묶고, 분류 안에서는 자켓 → 넥타이 → 리본 → 후드 → 조끼 → 블라우스 → 셔츠 → 상의 → 치마 → 바지 → 반바지 순으로 정렬한다", () => {
  const product = (itemType: string, part: "TOP" | "BOTTOM", { name = itemType, category = "학생복", season = "WINTER" }: { name?: string; category?: string; season?: "WINTER" | "SUMMER" } = {}) =>
    ({ name, category, itemType, pattern: { part, season } });

  const sorted = [
    product("하의", "BOTTOM", { category: "체육복", name: "체육복 하의" }),
    product("반바지", "BOTTOM", { season: "SUMMER", category: "생활복" }),
    product("바지", "BOTTOM", { category: "생활복", name: "생활복 바지" }),
    product("후드", "TOP", { category: "생활복", name: "생활복 후드" }),
    product("바지", "BOTTOM"),
    product("리본", "TOP"),
    product("카라반팔티", "TOP", { season: "SUMMER" }), // 분류를 학생복으로 넣어도 생활복으로 묶는다
    product("조끼", "TOP"),
    product("반고무줄바지", "BOTTOM"),
    product("상의", "TOP", { category: "체육복", name: "체육복 상의" }),
    product("셔츠", "TOP", { season: "SUMMER", name: "하복 셔츠" }),
    product("넥타이", "TOP"),
    product("치마", "BOTTOM"),
    product("후드", "TOP"),
    product("블라우스", "TOP"),
    product("셔츠", "TOP"),
    product("재킷", "TOP", { name: "재킷" }),
    product("자켓", "TOP", { name: "자켓 여" }),
    product("자켓", "TOP", { name: "자켓 남" }),
  ].sort(byProduct).map(({ name }) => name);

  expect(sorted).toEqual([
    "자켓 남", "자켓 여", "재킷", "넥타이", "리본", "후드", "조끼", "블라우스", "셔츠", "하복 셔츠",
    "치마", "바지", "반고무줄바지",
    "생활복 후드", "카라반팔티", "생활복 바지", "반바지",
    "체육복 상의", "체육복 하의",
  ]);
});
