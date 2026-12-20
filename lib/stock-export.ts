import type ExcelJS from "exceljs";
import type { GarmentPart, Season } from "@prisma/client";
import { genderLabel, partLabel, seasonLabel } from "./presentation";
import type { CellNames, NameQty, ReportRow } from "./stock-report";

// 예약 현황 엑셀: 학교 하나 = 시트 하나. 주문이 있는 사이즈마다 총 · 예약 · 출고, 학생은 한 명이 한 셀(이름 | 벌).
// 사이즈 하나가 학생 수만큼 줄을 쓰고, 사이즈·수량 칸은 그 줄들을 세로로 병합한다. 품목마다 합계 줄과 빈 행 3개, 맨 아래 학교 합계.
type School = { id: string; name: string; year: number };
const HEAD = ["계절", "부위", "품목", "성별", "사이즈", "총", "예약", "예약 학생", "벌", "출고", "출고 학생", "벌"];
const MERGED = [1, 2, 3, 4, 5, 6, 7, 10]; // 사이즈 줄마다 세로 병합하는 열
const NAME_COLS = [3, 8, 11]; // 왼쪽 정렬
const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
const sum = (list: NameQty[]) => list.reduce((t, n) => t + n.qty, 0);
// 열 너비 = 그 열에서 가장 긴 글자(한글·전각은 2칸) + 여백. 칸 안 글자가 가려지지 않게.
export const textWidth = (v: unknown) => [...String(v ?? "")].reduce((w, ch) => w + (ch.charCodeAt(0) >= 0x1100 ? 2 : 1), 0);

export function addStockSheet(wb: ExcelJS.Workbook, school: School, rows: ReportRow[], names: Map<string, CellNames>, note: string[]) {
  // 시트 이름: 31자, []:*?/\ 금지, 같은 이름이면 연도를 붙인다(학생 엑셀과 같은 규칙)
  const base = school.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 24);
  const ws = wb.addWorksheet(wb.getWorksheet(base) ? `${base} ${school.year}` : base);
  // 한 줄 전체를 쓰는 줄(학교 제목·설명·품목 제목): 12칸을 병합하고 너비 계산에서 뺀다
  const wide = new Set<number>();
  const wideRow = (text: string) => { const row = ws.addRow([text]); ws.mergeCells(row.number, 1, row.number, HEAD.length); wide.add(row.number); return row; };
  wideRow(`${school.name} ${school.year} 예약 현황`).font = { bold: true, size: 14 };
  for (const line of note) wideRow(line).font = { color: { argb: "FF595959" } }; // 설명은 한 줄에 하나(길면 잘린다)
  const head = ws.addRow(HEAD);
  ws.views = [{ state: "frozen", ySplit: head.number }]; // 머리글까지 고정
  head.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = solid("FF44546A"); c.border = border; c.alignment = { horizontal: "center", vertical: "middle" }; });

  const style = (row: ExcelJS.Row, fill?: string) => row.eachCell({ includeEmpty: true }, (c, col) => {
    c.border = border;
    if (fill) c.fill = solid(fill);
    c.alignment = { vertical: "middle", horizontal: NAME_COLS.includes(col) ? "left" : "center" };
  });

  const all = { reserved: 0, shipped: 0 };
  for (const season of ["WINTER", "SUMMER"] as Season[]) for (const part of ["TOP", "BOTTOM"] as GarmentPart[]) for (const r of rows.filter((x) => x.season === season && x.part === part)) {
    const lines = r.sizes.map((s) => ({ size: s.size, cell: names.get(`${school.id}:${s.skuId}`) })).filter((s) => s.cell && (s.cell.reserved.length || s.cell.shipped.length));
    if (!lines.length) continue; // 주문 없는 품목은 건너뛴다
    const title = wideRow(`${seasonLabel[season]} · ${partLabel[part]} · ${r.name} (${genderLabel[r.gender]})`);
    title.font = { bold: true, size: 12 }; title.getCell(1).fill = solid("FFDDEBF7"); title.getCell(1).border = border;
    const t = { reserved: 0, shipped: 0 };
    for (const { size, cell } of lines) {
      const { reserved: rs, shipped: ss } = cell!;
      const reserved = sum(rs), shipped = sum(ss);
      t.reserved += reserved; t.shipped += shipped;
      const n = Math.max(rs.length, ss.length);
      const top = ws.rowCount + 1;
      for (let k = 0; k < n; k++) {
        const head = k === 0 ? [seasonLabel[season], partLabel[part], r.name, genderLabel[r.gender], size, reserved + shipped, reserved] : ["", "", "", "", "", "", ""];
        style(ws.addRow([...head, rs[k]?.name ?? "", rs[k]?.qty ?? "", k === 0 ? shipped : "", ss[k]?.name ?? "", ss[k]?.qty ?? ""]));
      }
      if (n > 1) for (const col of MERGED) ws.mergeCells(top, col, top + n - 1, col);
    }
    const subtotal = ws.addRow(["", "", `${r.name} 합계`, genderLabel[r.gender], "", t.reserved + t.shipped, t.reserved, "", "", t.shipped, "", ""]);
    style(subtotal, "FFF2F2F2"); subtotal.font = { bold: true };
    ws.addRows([[], [], []]); // 품목 사이 빈 행 3개(손으로 적을 칸)
    all.reserved += t.reserved; all.shipped += t.shipped;
  }
  const total = ws.addRow(["", "", "학교 합계", "", "", all.reserved + all.shipped, all.reserved, "", "", all.shipped, "", ""]);
  style(total, "FFD6DCE4"); total.font = { bold: true };
  HEAD.forEach((_, i) => {
    let w = 0;
    ws.getColumn(i + 1).eachCell({ includeEmpty: false }, (c, n) => { if (!wide.has(n)) w = Math.max(w, textWidth(c.value)); });
    ws.getColumn(i + 1).width = w + 3;
  });
  // 병합 줄(제목)이 열 너비 합보다 길면 모자란 만큼 품목 열을 넓힌다
  const widest = Math.max(...[...wide].map((n) => textWidth(ws.getCell(n, 1).value) + 2));
  const short = widest - ws.columns.reduce((t, c) => t + (c.width ?? 0), 0);
  if (short > 0) ws.getColumn(3).width = (ws.getColumn(3).width ?? 0) + short;
  return ws;
}
