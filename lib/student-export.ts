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
// 품목 상태: 수령 방식 + 진행(출고는 매장에선 '수령 완료'로 읽힌다)
const stateOf = (status: OrderStatus, i: ExportStudent["orders"][number]["items"][number]) => {
  const s = itemState(status, i);
  const progress = s === "출고" ? "수령 완료" : i.receivedQty > 0 ? `일부 수령 ${i.receivedQty}/${i.quantity}` : s ?? orderStatusLabel[status];
  return `${fulfillmentLabel[i.fulfillment]} · ${progress}`;
};

const INFO = ["번호", "학생 ID", "성명", "성별", "생년월일", "입학 연도", "학년", "출신 학교", "키(cm)", "몸무게(kg)", "학생 연락처", "보호자 연락처", "배송지", "등록일", "입장 승인일", "주문번호", "주문 상태"];
const PAY = ["결제 금액", "낸 금액", "차액", "결제 상태", "결제 수단", "비고"];
const SUB = ["SIZE", "수량", "상태"];
const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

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

  // 머리글 3줄: 그룹(학생 정보·동복·하복·결제) / 품목 이름 / SIZE·수량·상태
  const first = INFO.length + 1;
  const row1: string[] = [...INFO.map((_, i) => (i ? "" : school.name))];
  const row2: string[] = [...INFO.map(() => "")];
  const row3: string[] = [...INFO];
  for (const p of products) { row1.push(seasonLabel[p.pattern.season], "", ""); row2.push(label(p), "", ""); row3.push(...SUB); }
  for (const e of extra) { row1.push(e); row2.push(""); row3.push(""); }
  row1.push("결제", ...PAY.slice(1).map(() => "")); row2.push(...PAY.map(() => "")); row3.push(...PAY);
  ws.addRows([row1, row2, row3]);

  const merge = (r1: number, c1: number, r2: number, c2: number) => { if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2); };
  merge(1, 1, 2, INFO.length);
  products.forEach((p, k) => merge(2, first + k * 3, 2, first + k * 3 + 2));
  for (const season of ["WINTER", "SUMMER"] as const) {
    const cols = products.flatMap((p, k) => (p.pattern.season === season ? [k] : []));
    if (cols.length) merge(1, first + cols[0] * 3, 1, first + cols.at(-1)! * 3 + 2);
  }
  const extraCol = first + products.length * 3;
  extra.forEach((_, k) => merge(1, extraCol + k, 3, extraCol + k));
  const payCol = extraCol + extra.length;
  merge(1, payCol, 2, payCol + PAY.length - 1);
  for (let r = 1; r <= 3; r++) ws.getRow(r).eachCell({ includeEmpty: true }, (c) => {
    c.font = { bold: true }; c.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; c.border = border;
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r === 1 ? "FFD9E1F2" : "FFF2F2F2" } };
  });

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
    // 한 품목에 사이즈가 여럿이면(예: 셔츠 130·140) 칸 안에서 줄을 바꿔 나란히 적는다
    for (const p of products) {
      const mine = lines.filter(({ i }) => i.sku.product.id === p.id);
      cells.push(mine.map(({ i }) => i.sku.size).join("\n") || null, mine.length ? mine.map(({ i }) => i.quantity).join("\n") : null, mine.map(({ o, i }) => stateOf(o.status, i)).join("\n") || null);
    }
    if (nameTags) cells.push(orders.reduce((t, o) => t + o.nameTagBundleQty, 0) || null);
    cells.push(lines.filter(({ i }) => !known.has(i.sku.product.id)).map(({ o, i }) => `${i.sku.product.name} ${i.sku.size} ×${i.quantity} (${stateOf(o.status, i)})`).join("\n") || null);
    const notes = lines.filter(({ i }) => i.alterationNote).map(({ i }) => `${i.sku.product.name}: ${i.alterationNote}`);
    cells.push(orders.length ? sum("total") : null, orders.length ? sum("paid") : null, orders.length ? sum("balance") : null,
      [...new Set(pay.map((p) => paymentStateLabel[p.state]))].join(", "), [...new Set(orders.flatMap((o) => o.payments.filter((p) => p.amount > 0).map((p) => p.method)))].join(", "),
      notes.join("\n"));
    const row = ws.addRow(cells);
    row.eachCell({ includeEmpty: true }, (c) => { c.border = border; c.alignment = { vertical: "top", wrapText: true }; });
    for (let k = 0; k < 3; k++) row.getCell(payCol + k).numFmt = "#,##0";
  });

  ws.columns.forEach((col, k) => { col.width = k === 1 ? 28 : k + 1 >= first && k + 1 < extraCol && (k + 1 - first) % 3 === 2 ? 16 : k === 12 ? 30 : 11; });
  ws.getColumn(payCol + PAY.length - 1).width = 30;
  return ws;
}
