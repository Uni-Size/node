import ExcelJS from "exceljs";
import type { FulfillmentMethod, OrderStatus, Season, StockState, WorkStatus } from "@prisma/client";
import { paymentSummary } from "./orders";
import { byProduct, genderLabel, itemState, orderStatusLabel, paymentStateLabel, seasonLabel } from "./presentation";

// 학생 관리 엑셀(학교별 시트): 매장 판매 일보처럼 학생 한 줄에 개인정보 · 품목별 사이즈/수량/상태 · 결제를 모두 담는다.
// 작성 중·취소 주문은 뺀다. 한 학생 주문이 여럿이면(추가 주문) 한 줄에 합친다. 주문 없는 학생도 명단으로 넣는다.
type Product = { id: string; name: string; category: string; itemType: string; pattern: { season: Season; part: "TOP" | "BOTTOM"; gender: "MALE" | "FEMALE" | "UNISEX" } };
export type ExportSchool = { id: string; name: string; year: number; products: { product: Product }[] };
export type ExportStudent = {
  id: string; name: string; gender: string; birthDate: Date; admissionYear: number; admissionGrade: number; previousSchool: string | null;
  heightCm: number | null; weightKg: number | null; phone: string | null; guardianPhone: string; createdAt: Date; admittedAt: Date | null; schoolId: string;
  orders: {
    orderNumber: string; status: OrderStatus; deliveryAddress: string | null; nameTagBundleQty: number; nameTagBundlePrice: number;
    payments: { amount: number; method: string }[];
    items: {
      quantity: number; supportedQty: number; unitPrice: number; receivedQty: number; nameTagAttachmentQty: number; fulfillment: FulfillmentMethod;
      alteration: WorkStatus; alterationNote: string | null; nameTag: WorkStatus; stock: StockState; sku: { size: string; product: Product };
    }[];
  }[];
};

const ymd = (d: Date | null) => (d ? d.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }) : "");
const tel = (p: string | null) => p?.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3") ?? "";
const fulfillmentLabel: Record<FulfillmentMethod, string> = { PICKUP: "매장", DELIVERY: "택배" };
type Item = ExportStudent["orders"][number]["items"][number];
// 품목 진행(출고는 매장에선 '수령 완료'로 읽힌다)
const progressOf = (status: OrderStatus, i: Item) => {
  const s = itemState(status, i);
  return s === "출고" ? "수령 완료" : i.receivedQty > 0 ? `일부 수령 ${i.receivedQty}/${i.quantity}` : s ?? orderStatusLabel[status];
};
// 품목 칸(SUB 순서): SIZE · 수량 · 수선 · 수령 방법 · 진행
const fieldsOf = (status: OrderStatus, i: Item) => [i.sku.size, String(i.quantity), i.alterationNote ?? "", fulfillmentLabel[i.fulfillment], progressOf(status, i)];

const INFO = ["번호", "학생 ID", "성명", "성별", "생년월일", "입학 연도", "학년", "출신 학교", "키(cm)", "몸무게(kg)", "학생 연락처", "보호자 연락처", "배송지", "등록일", "입장 승인일", "주문번호", "주문 상태"];
const PAY = ["결제 금액", "낸 금액", "차액", "결제 상태", "결제 수단"];
const SUB = ["SIZE", "수량", "수선", "수령 방법", "진행"];
const W = SUB.length;
const text = (c: ExcelJS.Cell) => String(c.value ?? "");
const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
const thick = { style: "medium" as const, color: { argb: "FF595959" } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
// 머리글 색(1줄·2줄·3줄): 학생 정보 회색, 동복 파랑, 하복 주황, 결제 초록
const HEAD = {
  info: ["FF44546A", "FFD6DCE4", "FFD6DCE4"], extra: ["FF7F7F7F", "FFEDEDED", "FFEDEDED"], pay: ["FF548235", "FFE2EFDA", "FFE2EFDA"],
  WINTER: ["FF2F5597", "FFB4C7E7", "FFDDEBF7"], SUMMER: ["FFC55A11", "FFF8CBAD", "FFFCE4D6"],
};
// 진행 칸 색: 칸 안에 여러 줄이면 가장 덜 진행된 것 기준(확인 전 → … → 수령 완료)
const PROGRESS: [string, string, string][] = [
  ["확인 전", "FFEDEDED", "FF595959"], ["예약", "FFFCE4D6", "FF843C0C"], ["수선 대기", "FFFFF2CC", "FF7F6000"], ["수선 중", "FFFFE699", "FF7F6000"],
  ["일부 수령", "FFDDEBF7", "FF1F3864"], ["준비 완료", "FFE2EFDA", "FF375623"], ["수령 완료", "FFC6EFCE", "FF006100"],
];
const PAY_STATE: Record<string, [string, string]> = {
  "결제 대기": ["FFFFC7CE", "FF9C0006"], "환불 필요": ["FFE4DFEC", "FF5B2C6F"], "결제 완료": ["FFC6EFCE", "FF006100"], "결제 전": ["FFEDEDED", "FF595959"],
};

export function addSchoolSheet(wb: ExcelJS.Workbook, school: ExportSchool, students: ExportStudent[]) {
  // 학교 품목 = 열. 동복 묶음 → 하복 묶음(각각 매장 품목 순서), 같은 계절에 이름이 겹치면 성별을 붙인다.
  const products = school.products.map((p) => p.product)
    .sort((a, b) => Number(a.pattern.season === "SUMMER") - Number(b.pattern.season === "SUMMER") || byProduct(a, b));
  const label = (p: Product) =>
    products.some((q) => q !== p && q.name === p.name && q.pattern.season === p.pattern.season) ? `${p.name}(${genderLabel[p.pattern.gender]})` : p.name;
  const known = new Set(products.map((p) => p.id));
  const nameTags = students.some((s) => s.orders.some((o) => o.nameTagBundleQty > 0));
  const extra = [...(nameTags ? ["명찰 묶음"] : []), "기타 품목"];

  // 시트 이름: 31자, []:*?/\ 금지, 같은 이름이면 연도를 붙여 구분한다
  const base = school.name.replace(/[[\]:*?/\\]/g, " ").slice(0, 24);
  const ws = wb.addWorksheet(wb.getWorksheet(base) ? `${base} ${school.year}` : base, { views: [{ state: "frozen", xSplit: 3, ySplit: 3 }] });

  // 머리글 3줄: 그룹(학생 정보·동복·하복·결제) / 품목 이름 / SIZE·수량·수선·수령 방법·진행
  const first = INFO.length + 1;
  const row1: string[] = [...INFO.map((_, i) => (i ? "" : school.name))];
  const row2: string[] = [...INFO.map(() => "")];
  const row3: string[] = [...INFO];
  for (const p of products) { row1.push(seasonLabel[p.pattern.season], ...SUB.slice(1).map(() => "")); row2.push(label(p), ...SUB.slice(1).map(() => "")); row3.push(...SUB); }
  for (const e of extra) { row1.push(e); row2.push(""); row3.push(""); }
  row1.push("결제", ...PAY.slice(1).map(() => "")); row2.push(...PAY.map(() => "")); row3.push(...PAY);
  ws.addRows([row1, row2, row3]);

  const merge = (r1: number, c1: number, r2: number, c2: number) => { if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2); };
  merge(1, 1, 2, INFO.length);
  products.forEach((p, k) => merge(2, first + k * W, 2, first + k * W + W - 1));
  for (const season of ["WINTER", "SUMMER"] as const) {
    const cols = products.flatMap((p, k) => (p.pattern.season === season ? [k] : []));
    if (cols.length) merge(1, first + cols[0] * W, 1, first + cols.at(-1)! * W + W - 1);
  }
  const extraCol = first + products.length * W;
  extra.forEach((_, k) => merge(1, extraCol + k, 3, extraCol + k));
  const payCol = extraCol + extra.length;
  merge(1, payCol, 2, payCol + PAY.length - 1);
  const last = payCol + PAY.length - 1;
  const group = (c: number) => c < first ? HEAD.info : c < extraCol ? HEAD[products[Math.floor((c - first) / W)].pattern.season] : c < payCol ? HEAD.extra : HEAD.pay;
  // 품목 묶음·기타·결제가 시작하는 열 왼쪽에 굵은 선
  const starts = new Set([first, ...products.map((_, k) => first + k * W), extraCol, payCol]);
  const edge = (c: number) => (starts.has(c) ? { ...border, left: thick } : border);
  // 병합 칸은 서식을 공유하니 아래 줄부터 칠해 위 줄(대표 칸) 서식이 남게 한다
  for (let r = 3; r >= 1; r--) {
    for (let c = 1; c <= last; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { bold: true, size: r === 1 ? 12 : 10, color: { argb: r === 1 ? "FFFFFFFF" : "FF262626" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = edge(c); cell.fill = solid(group(c)[r - 1]);
    }
    ws.getRow(r).height = [24, 32, 20][r - 1];
  }
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: last } };
  const qtyTotal = products.map(() => 0);
  let tagTotal = 0;
  const payTotal = [0, 0, 0];

  students.forEach((s, n) => {
    const orders = s.orders.filter((o) => o.status !== "DRAFT" && o.status !== "CANCELLED");
    const pay = orders.map(paymentSummary);
    const sum = (k: "total" | "paid" | "balance") => pay.reduce((t, p) => t + p[k], 0);
    const cells: (string | number | null)[] = [
      n + 1, s.id, s.name, s.gender, ymd(s.birthDate), s.admissionYear, s.admissionGrade, s.previousSchool ?? "", s.heightCm, s.weightKg,
      tel(s.phone), tel(s.guardianPhone), orders.map((o) => o.deliveryAddress).filter(Boolean).join("\n"), ymd(s.createdAt), ymd(s.admittedAt),
      orders.map((o) => o.orderNumber).join("\n"), orders.map((o) => orderStatusLabel[o.status]).join("\n"),
    ];
    const lines = orders.flatMap((o) => o.items.map((i) => ({ o, i })));
    // 한 품목에 사이즈가 여럿이면(예: 셔츠 130·140) 칸마다 줄을 바꿔 같은 줄끼리 맞춘다
    for (const p of products) {
      const mine = lines.filter(({ i }) => i.sku.product.id === p.id).map(({ o, i }) => fieldsOf(o.status, i));
      qtyTotal[products.indexOf(p)] += mine.reduce((t, f) => t + Number(f[1]), 0);
      for (let k = 0; k < W; k++) {
        const v = mine.map((f) => f[k]);
        cells.push(v.some(Boolean) ? (k === 1 && v.length === 1 ? Number(v[0]) : v.join("\n")) : null);
      }
    }
    const tags = orders.reduce((t, o) => t + o.nameTagBundleQty, 0);
    tagTotal += tags;
    if (nameTags) cells.push(tags || null);
    cells.push(lines.filter(({ i }) => !known.has(i.sku.product.id)).map(({ o, i }) => { const [size, qty, note, how, progress] = fieldsOf(o.status, i); return `${i.sku.product.name} ${size} ×${qty}${note ? ` 수선 ${note}` : ""} (${how} · ${progress})`; }).join("\n") || null);
    cells.push(orders.length ? sum("total") : null, orders.length ? sum("paid") : null, orders.length ? sum("balance") : null,
      [...new Set(pay.map((p) => paymentStateLabel[p.state]))].join(", "), [...new Set(orders.flatMap((o) => o.payments.filter((p) => p.amount > 0).map((p) => p.method)))].join(", "));
    if (orders.length) (["total", "paid", "balance"] as const).forEach((k, j) => (payTotal[j] += sum(k)));
    const row = ws.addRow(cells);
    const zebra = n % 2 ? "FFF7F9FC" : undefined;
    for (let c = 1; c <= last; c++) {
      const cell = row.getCell(c);
      const sub = c >= first && c < extraCol ? (c - first) % W : -1;
      const text = String(cell.value ?? "");
      cell.border = edge(c);
      cell.alignment = { vertical: "middle", wrapText: true, horizontal: sub === 2 || c === 13 || c === extraCol + extra.length - 1 ? "left" : "center" };
      if (zebra && (c < first || c >= payCol)) cell.fill = solid(zebra);
      if (sub === 3 && text.includes("택배")) cell.font = { bold: true, color: { argb: "FF2F5597" } };
      const progress = sub === 4 && PROGRESS.find(([k]) => text.includes(k));
      if (progress) { cell.fill = solid(progress[1]); cell.font = { bold: true, color: { argb: progress[2] } }; }
    }
    row.getCell(3).font = { bold: true };
    for (let k = 0; k < 3; k++) row.getCell(payCol + k).numFmt = "#,##0";
    const balance = Number(row.getCell(payCol + 2).value ?? 0);
    if (balance) row.getCell(payCol + 2).font = { bold: true, color: { argb: balance > 0 ? "FF9C0006" : "FF5B2C6F" } };
    const state = PAY_STATE[Object.keys(PAY_STATE).find((k) => text(row.getCell(payCol + 3)).includes(k)) ?? ""];
    if (state) { row.getCell(payCol + 3).fill = solid(state[0]); row.getCell(payCol + 3).font = { bold: true, color: { argb: state[1] } }; }
    row.height = Math.max(20, 15 * Math.max(...cells.map((v) => String(v ?? "").split("\n").length)) + 4);
  });

  // 합계 줄: 품목별 수량, 명찰, 결제 금액
  const total = ws.addRow([]);
  total.getCell(3).value = `합계 ${students.length}명`;
  products.forEach((_, k) => (total.getCell(first + k * W + 1).value = qtyTotal[k] || null));
  if (nameTags) total.getCell(extraCol).value = tagTotal || null;
  payTotal.forEach((v, j) => { total.getCell(payCol + j).value = v; total.getCell(payCol + j).numFmt = "#,##0"; });
  for (let c = 1; c <= last; c++) {
    const cell = total.getCell(c);
    cell.font = { bold: true }; cell.fill = solid("FFFFF2CC"); cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.border = { ...edge(c), top: { style: "double", color: { argb: "FF595959" } } };
  }
  total.height = 22;

  // 수선·진행 칸은 넓게(SUB 2·4번째), 학생 ID·배송지도 넓게
  ws.columns.forEach((col, k) => { const sub = (k + 1 - first) % W; col.width = k === 1 ? 28 : k === 12 ? 30 : k + 1 >= first && k + 1 < extraCol ? [8, 6, 18, 9, 14][sub] : 11; });
  return ws;
}
