import { describe, expect, it } from "vitest";
import { parseSizeChart } from "../lib/size-chart";
import { parsePasted, toSizeChartText } from "./size-chart-editor";

describe("사이즈표 편집기", () => {
  it("엑셀(탭)·줄글 붙여넣기를 칸으로 나누고, 서버가 읽는 줄글로 사이즈 순 저장", () => {
    const rows = parsePasted("100\t160\t170\n95 150 - 160 40~50\n");
    expect(rows.map(({ id: _, ...r }) => r)).toEqual([
      { size: "100", hMin: "160", hMax: "170", wMin: "", wMax: "" },
      { size: "95", hMin: "150", hMax: "160", wMin: "40", wMax: "50" },
    ]);
    const text = toSizeChartText([...rows, { size: "", hMin: "", hMax: "", wMin: "", wMax: "" }]);
    expect(text).toBe("95 150-160 40-50\n100 160-170");
    expect(parseSizeChart(text).map((r) => r.size)).toEqual(["95", "100"]);
  });
});
