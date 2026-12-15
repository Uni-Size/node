import { describe, expect, it } from "vitest";
import { bySize, chartFor, formatSizeChart, normSize, parseSizeChart, recommendSize, recommendedSku } from "./size-chart";

describe("사이즈표 입력", () => {
  it("공백·탭·쉼표, - 와 ~, 몸무게 생략을 모두 읽는다", () => {
    expect(parseSizeChart("95 150-160 40-50\n100\t160~170\n\n105, 170-180, 60-70")).toEqual([
      { size: "95", heightMin: 150, heightMax: 160, weightMin: 40, weightMax: 50, sortOrder: 0 },
      { size: "100", heightMin: 160, heightMax: 170, weightMin: null, weightMax: null, sortOrder: 1 },
      { size: "105", heightMin: 170, heightMax: 180, weightMin: 60, weightMax: 70, sortOrder: 2 },
    ]);
  });
  it("형식 오류·뒤집힌 범위·중복 사이즈는 줄 번호와 함께 거절", () => {
    expect(() => parseSizeChart("95 150")).toThrow("1번째 줄");
    expect(() => parseSizeChart("95 150-160\n100 170-160")).toThrow("2번째 줄");
    expect(() => parseSizeChart("95 150-160\n95 160-170")).toThrow("같은 사이즈");
  });
  it("빈 칸은 사이즈표 없음, 저장한 표는 같은 글로 되돌린다", () => {
    expect(parseSizeChart("")).toEqual([]);
    expect(formatSizeChart(parseSizeChart("95 150-160 40-50\n100 160-170"))).toBe("95 150-160 40-50\n100 160-170");
  });
});

describe("사이즈 추천", () => {
  const chart = parseSizeChart("95 150-160 40-50\n100 160-170 50-60\n105 170-180 60-70");
  it("키·몸무게가 모두 맞는 사이즈", () => expect(recommendSize(chart, 155, 45)).toBe("95"));
  it("키는 작아도 몸무게가 크면 벗어난 합이 작은 쪽", () => expect(recommendSize(chart, 158, 58)).toBe("100"));
  it("경계값(160cm·50kg)은 두 사이즈 모두 맞으므로 큰 사이즈", () => expect(recommendSize(chart, 160, 50)).toBe("100"));
  it("표 밖이면 가장 가까운 끝 사이즈", () => {
    expect(recommendSize(chart, 140, 35)).toBe("95");
    expect(recommendSize(chart, 190, 90)).toBe("105");
  });
  it("키가 없거나 표가 비면 추천 없음", () => {
    expect(recommendSize(chart, null, 50)).toBeNull();
    expect(recommendSize([], 160, 50)).toBeNull();
  });
});

describe("품목 추천 SKU", () => {
  const chart = parseSizeChart("95 150-160 40-50\n100 160-170 50-60\n105 170-180 60-70");
  it("품목에 있는 사이즈 중에서만 고른다", () => {
    expect(recommendedSku([{ id: "s95", size: "95" }, { id: "s105", size: "105" }], chart, 165, 55)).toBe("s105");
    expect(recommendedSku([{ id: "s95", size: "95" }], chart, null, 55)).toBeNull();
  });
});

describe("문자 사이즈·기본표", () => {
  it("S~6XL을 순서대로, 숫자 먼저 정렬하고 XXL은 2XL로 본다", () => {
    expect(["2XL", "M", "100", "XS", "6XL", "L", "85", "S", "XL"].sort(bySize)).toEqual(["85", "100", "XS", "S", "M", "L", "XL", "2XL", "6XL"]);
    expect(normSize("xxl")).toBe("2XL");
  });
  it("추천표가 없으면 판매 사이즈와 겹치는 기본표로 추천한다", () => {
    const skus = (sizes: string[]) => sizes.map((size) => ({ id: size, size }));
    expect(recommendedSku(skus(["62", "65", "68", "71", "116"]), [], 156, 47.9)).toBe("68");
    expect(recommendedSku(skus(["85", "90", "95", "100", "135"]), [], 158, 51)).toBe("100");
    expect(recommendedSku(skus(["S", "M", "L", "XXL"]), [], 158, 51)).toBe("L");
    expect(recommendedSku(skus(["S", "M", "L", "XXL"]), [], 170, 72)).toBe("XXL");
    expect(recommendedSku(skus(["FREE"]), [], 150, 40)).toBe("FREE");
    expect(chartFor([], ["76"]).rows).toEqual([]);
    expect(chartFor([{ size: "95" }], ["95"]).fallback).toBeUndefined();
    expect(chartFor([], ["95", "100"]).rows.find(({ size }) => size === "100")).toMatchObject({ weightMin: 49, weightMax: 59 });
  });
});
