import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { addStockSheets } from "./stock-export";
import type { NameQty, ReportRow } from "./stock-report";

type Qty = [size: string, reserved: number, shipped: number];
const row = (id: string, name: string, sizes: Qty[], extra: Partial<ReportRow> = {}): ReportRow =>
  ({ id, name, gender: "MALE", season: "WINTER", part: "TOP", sizes: sizes.map(([size, reserved, shipped]) => ({ skuId: `${id}-${size}`, size, count: { reserved, shipped, order: 0 }, people: 0 })), ...extra });
const school = { id: "s1", name: "가나중학교" };

describe("예약 현황 엑셀", async () => {
  const names = new Map<string, NameQty[]>([["s1:j-95", [{ name: "김민수", qty: 1 }]], ["s1:j-100", [{ name: "박지훈", qty: 1 }, { name: "최유나", qty: 2 }]]]);
  const made = new ExcelJS.Workbook();
  addStockSheets(made, school, [
    row("j", "남자자켓", [["90", 0, 0], ["95", 1, 2], ["100", 3, 0]]),
    row("p", "바지", [["71", 0, 0]], { part: "BOTTOM" }),
    row("t", "넥타이", [["FREE", 0, 4]]),
    row("w", "셔츠", [["95", 1, 0]]),
    row("s", "셔츠", [["95", 1, 0]], { season: "SUMMER" }),
  ], names, "집계 기준");
  // 실제 파일로 저장했다가 다시 읽어서 확인한다
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await made.xlsx.writeBuffer());
  const ws = wb.getWorksheet("남자자켓")!;
  const v = (a: string) => ws.getCell(a).value;

  it("품목마다 시트 하나, 주문 없는 품목은 빼고 같은 이름은 계절·성별로 구분", () =>
    expect(wb.worksheets.map((w) => w.name)).toEqual(["남자자켓", "넥타이", "셔츠 (동복 남)", "셔츠 (하복 남)"]));

  it("학교 · 품목 · 총 판매개수", () => expect([v("B2"), v("B3"), v("F3"), v("J3")]).toEqual(["가나중학교", "남자자켓", "총 판매개수", 6]));

  it("사이즈마다 총 · 출고 · 예약(주문 없는 사이즈도 0으로)", () => {
    expect([v("B4"), v("D4"), v("F4")]).toEqual([90, 95, 100]);
    expect(["B5", "B6", "B7", "B9", "B10"].map(v)).toEqual(["총", "출고", "예약", "재고", "주문"]);
    expect(["C5", "C6", "C7"].map(v)).toEqual([0, 0, 0]);
    expect(["E5", "E6", "E7"].map(v)).toEqual([3, 2, 1]);
  });

  it("재고 · 주문은 비워 둔다", () => expect(["C9", "C10", "E9", "E10"].map(v)).toEqual([null, null, null, null]));

  it("사이즈 아래에 예약자 명단", () => {
    expect([v("A13"), v("B13"), v("D13"), v("D14"), v("F13"), v("F14")]).toEqual(["예약자명단", null, "김민수 95 X 1", null, "박지훈 100 X 1", "최유나 100 X 2"]);
  });

  it("시트 이름은 금지 문자·31자·대소문자 중복을 피한다", () => {
    const w = new ExcelJS.Workbook();
    const long = "가".repeat(40);
    addStockSheets(w, school, [row("a", "A/B", [["95", 1, 0]]), row("b", "a:b", [["95", 1, 0]]), row("c", long, [["95", 1, 0]]), row("d", `${long}나`, [["95", 1, 0]])], new Map(), "");
    expect(w.worksheets.map((x) => x.name)).toEqual(["A B", "a b 2", "가".repeat(31), `${"가".repeat(29)} 2`]);
  });
});
