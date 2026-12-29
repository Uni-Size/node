import type ExcelJS from "exceljs";
import type { GarmentPart, Season } from "@prisma/client";
import { genderLabel, seasonLabel } from "./presentation";
import type { NameQty, ReportRow } from "./stock-report";

// 예약 현황 엑셀(매장 "주문 개수 만드는 폼"): 품목 하나 = 시트 하나, 사이즈마다 두 칸(이름 | 값).
// 총 · 출고 · 예약은 채우고, 재고 · 주문은 손으로 적게 비워 둔다. 표 아래에는 사이즈별 예약자 명단.
type School = { id: string; name: string };
const MIN_PAIRS = 6; // 단일 사이즈 품목도 제목·총 판매개수가 들어가게 표는 최소 여섯 사이즈 너비
const line = (style: "thin" | "medium", argb = "FF000000") => ({ style, color: { argb } });
const thin = line("thin", "FFA6A6A6");
const medium = line("medium");
const GRAY = "FFF2F2F2", BLUE = "FF83CAEB", LIGHT_BLUE = "FFCAEDFB", DIVIDER = "FF808080";
const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
const FONT = "맑은 고딕";
// 글자 너비(한글·전각은 2칸)
export const textWidth = (v: unknown) => [...String(v ?? "")].reduce((w, ch) => w + (ch.charCodeAt(0) >= 0x1100 ? 2 : 1), 0);

// 시트 이름: 31자, []:*?/\ 와 양끝 ' 금지, 대소문자만 다른 이름도 겹침으로 본다. 겹치면 번호를 붙인다.
function sheetName(wb: ExcelJS.Workbook, name: string) {
  const clean = name.replace(/[[\]:*?/\\']/g, " ").trim() || "품목";
  const used = new Set(wb.worksheets.map((w) => w.name.toLowerCase()));
  for (let i = 1; ; i++) {
    const tail = i === 1 ? "" : ` ${i}`;
    const candidate = clean.slice(0, 31 - tail.length) + tail;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

// note는 화면 양식을 건드리지 않게 인쇄 바닥글로만 넣는다. withSchool: 여러 학교를 한 파일에 담을 때 시트 이름 앞에 학교를 붙인다.
export function addStockSheets(wb: ExcelJS.Workbook, school: School, rows: ReportRow[], reserved: Map<string, NameQty[]>, note: string, withSchool = false) {
  for (const season of ["WINTER", "SUMMER"] as Season[]) for (const part of ["TOP", "BOTTOM"] as GarmentPart[]) for (const r of rows.filter((x) => x.season === season && x.part === part)) {
    const total = r.sizes.reduce((t, s) => t + s.count.reserved + s.count.shipped, 0);
    if (!total) continue; // 주문 없는 품목은 건너뛴다
    // 이름이 같은 품목(동복·하복, 남·여)은 계절·성별로 구분한다
    const title = rows.some((x) => x !== r && x.name === r.name) ? `${r.name} (${seasonLabel[r.season]} ${genderLabel[r.gender]})` : r.name;
    const ws = wb.addWorksheet(sheetName(wb, withSchool ? `${school.name} ${title}` : title));
    drawSheet(ws, school, title, total, r.sizes.map((s) => ({ ...s, names: reserved.get(`${school.id}:${s.skuId}`) ?? [] })), note);
  }
}

function drawSheet(ws: ExcelJS.Worksheet, school: School, title: string, total: number, sizes: (ReportRow["sizes"][number] & { names: NameQty[] })[], note: string) {
  const pairs = Math.max(sizes.length, MIN_PAIRS);
  const first = 2, last = first + pairs * 2 - 1; // 표는 B열부터
  const lists = sizes.map((s) => s.names.map((n) => `${n.name} ${s.size} X ${n.qty}`));

  // 명단 글자가 옆 사이즈 칸에 가려지지 않게 가장 긴 이름에 맞춘다(기본은 양식 너비)
  const pairWidth = Math.max(13.2, ...lists.flat().map((t) => textWidth(t) + 1), ...sizes.map((s) => textWidth(s.size) + 1));
  ws.getColumn(1).width = 11;
  for (let c = first; c <= last; c++) ws.getColumn(c).width = pairWidth / 2;
  [16, 31.5, 17.25, 16, 30, 30, 30, 5, 30, 30, 5].forEach((h, i) => { ws.getRow(i + 1).height = h; });

  const put = (row: number, col: number, value: ExcelJS.CellValue, size = 10, horizontal: "center" | "left" = "center") => {
    const c = ws.getCell(row, col);
    c.value = value; c.font = { name: FONT, size }; c.alignment = { horizontal, vertical: "middle" };
    return c;
  };
  // 테두리: 표 바깥과 제목·품목·사이즈 줄 사이는 굵게, 안쪽은 얇게(3행 안쪽은 품목 칸 오른쪽만)
  const nameEnd = first + Math.min(7, pairs * 2 - 8) - 1; // 품목명 칸의 끝(뒤로 총 판매개수 4칸 + 값 4칸)
  for (let row = 2; row <= 10; row++) for (let col = first; col <= last; col++) {
    const inner = row > 3 ? thin : undefined;
    ws.getCell(row, col).border = {
      top: row <= 5 ? medium : thin,
      bottom: row <= 4 || row === 10 ? medium : thin,
      left: col === first || (row === 3 && col === nameEnd + 1) ? medium : inner,
      right: col === last || (row === 3 && col === nameEnd) ? medium : inner,
    };
    if (row === 8) ws.getCell(row, col).fill = solid(DIVIDER);
  }

  put(2, first, school.name, 22);
  put(3, first, title).fill = solid(BLUE);
  put(3, nameEnd + 1, "총 판매개수");
  put(3, nameEnd + 5, total).numFmt = '#,##0 "개"';
  ws.mergeCells(2, first, 2, last);
  ws.mergeCells(3, first, 3, nameEnd);
  ws.mergeCells(3, nameEnd + 1, 3, nameEnd + 4);
  ws.mergeCells(3, nameEnd + 5, 3, nameEnd + 8);
  for (let i = 0; i < pairs; i++) ws.mergeCells(4, first + i * 2, 4, first + i * 2 + 1);

  sizes.forEach((s, i) => {
    const col = first + i * 2;
    const { reserved, shipped } = s.count;
    put(4, col, /^\d+$/.test(s.size) ? Number(s.size) : s.size).fill = solid(GRAY);
    ([[5, "총", reserved + shipped], [6, "출고", shipped], [7, "예약", reserved], [9, "재고", null], [10, "주문", null]] as const).forEach(([row, label, value]) => {
      put(row, col, label).fill = solid(row < 8 ? GRAY : LIGHT_BLUE);
      put(row, col + 1, value);
    });
    lists[i].forEach((t, k) => { put(13 + k, col, t, 10, "left"); ws.mergeCells(13 + k, col, 13 + k, col + 1); });
  });
  put(13, 1, "예약자명단");

  // 인쇄: A4 가로, 너비를 한 장에 맞추고 명단이 길면 다음 장으로(표 제목 줄 반복)
  ws.pageSetup = { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "2:4" };
  ws.headerFooter.oddFooter = `&L${note}&R&P / &N`;
}
