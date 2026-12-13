import { expect, it } from "vitest";
import { byProduct } from "./presentation";

it("품목을 셔츠·블라우스·카라티 → 하의 → 조끼 → 자켓·후드 → 체육복 → 하복 상의 → 하복 하의 순으로 정렬한다", () => {
  const p = (category: string, itemType: string, name = itemType) => ({ category, itemType, name, pattern: { season: name.startsWith("하복") ? "SUMMER" as const : "WINTER" as const } });
  const sorted = [
    p("체육복", "하의", "체육복 하의"), p("학생복", "바지"), p("학생복", "셔츠"), p("학생복", "새종류"), p("체육복", "상의", "체육복 상의"),
    p("학생복", "블라우스"), p("학생복", "카라반팔티"), p("학생복", "반바지", "하복 반바지"), p("학생복", "셔츠", "하복 셔츠"), p("학생복", "조끼"), p("학생복", "후드"), p("학생복", "자켓", "자켓 여"), p("학생복", "자켓", "자켓 남"),
  ].sort(byProduct).map((x) => x.name);
  expect(sorted).toEqual(["셔츠", "블라우스", "카라반팔티", "바지", "조끼", "자켓 남", "자켓 여", "후드", "새종류", "체육복 상의", "체육복 하의", "하복 셔츠", "하복 반바지"]);
});
