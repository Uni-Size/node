import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { addStockSheet, textWidth } from "./stock-export";
import type { CellNames, ReportRow } from "./stock-report";

const zero = { reserved: 0, shipped: 0, order: 0 };
const row = (id: string, name: string, sizes: string[]): ReportRow =>
  ({ id, name, gender: "MALE", season: "WINTER", part: "TOP", sizes: sizes.map((s) => ({ skuId: `${id}-${s}`, size: s, count: zero, people: 0 })) }) as ReportRow;

describe("예약 현황 엑셀", () => {
  const names = new Map<string, CellNames>([
    ["s1:j-95", { reserved: [{ name: "김민수", qty: 1 }], shipped: [{ name: "이서연", qty: 2 }] }],
    ["s1:j-100", { reserved: [{ name: "박지훈", qty: 1 }, { name: "최유나", qty: 2 }], shipped: [] }],
  ]);
  const wb = new ExcelJS.Workbook();
  const ws = addStockSheet(wb, { id: "s1", name: "가나고", year: 2027 }, [row("j", "자켓", ["90", "95", "100"]), row("p", "바지", ["71"])], names, ["집계 기준"]);
  const values = (n: number) => (ws.getRow(n).values as unknown[]).slice(1);

  it("머리글: 예약·출고 각각 학생 | 벌", () =>
    expect(values(3)).toEqual(["계절", "부위", "품목", "성별", "사이즈", "총", "예약", "예약 학생", "벌", "출고", "출고 학생", "벌"]));

  it("품목마다 제목 줄(한 줄 전체 병합)", () => {
    expect(ws.getCell(4, 1).value).toBe("동복 · 상의 · 자켓 (남)");
    expect(ws.getCell(4, 12).master.address).toBe("A4");
  });

  it("학생은 한 명이 한 셀, 수량은 옆 칸", () =>
    expect(values(5)).toEqual(["동복", "상의", "자켓", "남", "95", 3, 1, "김민수", 1, 2, "이서연", 2]));

  it("학생이 여럿이면 줄을 늘리고 사이즈·수량 칸은 세로 병합", () => {
    expect([ws.getCell(6, 8).value, ws.getCell(6, 9).value, ws.getCell(7, 8).value, ws.getCell(7, 9).value]).toEqual(["박지훈", 1, "최유나", 2]);
    expect(ws.getCell(6, 5).value).toBe("100");
    expect(ws.getCell(7, 5).master.address).toBe("E6");
    expect(ws.getCell(7, 10).master.address).toBe("J6"); // 출고 수량도 병합
    expect(ws.getCell(7, 8).isMerged).toBe(false); // 학생 칸은 병합하지 않는다
  });

  it("품목 합계 뒤 빈 행 3개, 학교 합계. 주문 없는 사이즈·품목은 뺀다", () => {
    expect([ws.getCell(8, 3).value, ws.getCell(8, 6).value, ws.getCell(8, 7).value, ws.getCell(8, 10).value]).toEqual(["자켓 합계", 6, 4, 2]);
    for (const n of [9, 10, 11]) expect(values(n).filter((v) => v != null && v !== "")).toEqual([]);
    expect([ws.getCell(12, 3).value, ws.getCell(12, 6).value, ws.getCell(12, 7).value, ws.getCell(12, 10).value]).toEqual(["학교 합계", 6, 4, 2]);
    expect(ws.rowCount).toBe(12);
  });

  it("열 너비는 가장 긴 글자에 맞춘다(제목 줄은 빼고)", () => {
    expect(textWidth("자켓 합계")).toBe(9);
    expect(ws.getColumn(3).width).toBe(textWidth("자켓 합계") + 3);
    expect(ws.getColumn(1).width).toBe(textWidth("계절") + 3); // 학교 제목·품목 제목은 병합 줄이라 넓히지 않는다
  });

  it("설명은 한 줄에 하나, 긴 제목은 품목 열을 넓혀 잘리지 않게", () => {
    const long = "가".repeat(80);
    const w = addStockSheet(new ExcelJS.Workbook(), { id: "x", name: long.slice(0, 20), year: 2027 }, [], new Map(), ["측정 기간 미정", `집계 ${long}`]);
    expect([w.getCell(2, 1).value, w.getCell(3, 1).value, w.getCell(4, 1).value]).toEqual(["측정 기간 미정", `집계 ${long}`, "계절"]);
    expect(w.views[0]).toMatchObject({ state: "frozen", ySplit: 4 });
    expect(w.columns.reduce((t, c) => t + (c.width ?? 0), 0)).toBeGreaterThanOrEqual(textWidth(`집계 ${long}`) + 2);
  });
});
