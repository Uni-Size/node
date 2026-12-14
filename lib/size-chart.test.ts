import { estimateWaistCm } from "./estimated-waist";
import { describe, expect, it } from "vitest";
import { formatSizeChart, parseSizeChart, recommendSize, recommendedSku, validateWaistSizeChart, waistOutOfRange } from "./size-chart";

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

describe("허리둘레 기준 주문 추천", () => {
  const chart = "62-66.5 85 90\n66.5-72.5 95";
  const skus = [{ id: "small", size: "85" }, { id: "large", size: "95" }];

  it("판매 후보만 추천하고, 구간 경계에서는 큰 쪽 행을 적용한다", () => {
    expect(recommendedSku(skus, [], null, null, chart, 65)).toBe("small");
    expect(recommendedSku(skus, [], null, null, chart, 66.5)).toBe("large");
    expect(recommendedSku(skus, [], null, null, chart, 73)).toBeNull();
  });

  it("기존 학생은 키·몸무게 표를 사용하고, 겹치는 허리 구간은 저장할 수 없다", () => {
    const legacy = parseSizeChart("95 150-160 40-50");
    expect(recommendedSku(skus, legacy, 155, 45, chart, null)).toBe("large");
    expect(() => validateWaistSizeChart("62-70 85\n66-72 90")).toThrow("2번째 줄");
  });
});

it("학생의 키·몸무게로 허리둘레를 추정해 기존 패턴 추천표를 조회한다", () => {
  const student = { heightCm: 158.5, weightKg: 51.7, birthDate: new Date("2012-01-01"), gender: "여" };
  const today = new Date("2025-06-01T00:00:00Z");
  const waist = estimateWaistCm(student, today);
  expect(waist).toBeCloseTo(68.14, 2);
  expect(recommendedSku([{ id: "skirt-68", size: "68" }], [], student.heightCm, student.weightKg, "66.5-69.5 68", waist)).toBe("skirt-68");
  expect(estimateWaistCm({ ...student, weightKg: null }, today)).toBeNull();
  expect(estimateWaistCm(student, new Date("2032-06-01T00:00:00Z"))).toBeNull();
});

describe("허리둘레표 범위 밖", () => {
  const chart = "62-66.5 85 90\n66.5-72.5 95";
  it("범위 밖이면 스태프 확인 대상", () => {
    expect(waistOutOfRange(chart, 44)).toBe(true);
    expect(waistOutOfRange(chart, 107)).toBe(true);
  });
  it("범위 안·추정값 없음·표 없음이면 아니다", () => {
    expect(waistOutOfRange(chart, 66.5)).toBe(false);
    expect(waistOutOfRange(chart, null)).toBe(false);
    expect(waistOutOfRange("", 44)).toBe(false);
  });
});
