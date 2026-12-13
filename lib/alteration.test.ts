import { describe, expect, it } from "vitest";
import { alterationNote, badAlterationNote } from "./alteration";

describe("바지 기장 수선", () => {
  it("총 길이를 인치 숫자로만 받는다", () => {
    expect(badAlterationNote("바지 기장", "38")).toBe(false);
    expect(badAlterationNote("바지 기장", "38.5")).toBe(false);
    expect(badAlterationNote("바지 기장", "2cm 줄임")).toBe(true);
    expect(badAlterationNote("바지 기장", "")).toBe(true);
    expect(badAlterationNote("바지 기장", "5")).toBe(true);
    expect(alterationNote("바지 기장", "38.5")).toBe("바지 기장: 총 길이 38.5inch");
  });
  it("다른 수선은 적은 그대로 남긴다", () => {
    expect(badAlterationNote("소매 길이", "1cm 줄임")).toBe(false);
    expect(badAlterationNote("소매 길이", "")).toBe(true);
    expect(alterationNote("소매 길이", "1cm 줄임")).toBe("소매 길이: 1cm 줄임");
  });
});
