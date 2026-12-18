import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { addSchoolSheet, type ExportSchool, type ExportStudent } from "./student-export";

const product = (id: string, name: string, itemType: string, season: "WINTER" | "SUMMER", part: "TOP" | "BOTTOM") =>
  ({ id, name, category: "교복", itemType, pattern: { season, part, gender: "UNISEX" as const } });
const shirt = product("p1", "셔츠", "셔츠", "WINTER", "TOP");
const pants = product("p2", "바지", "바지", "WINTER", "BOTTOM");
const tee = product("p3", "하복 상의", "셔츠", "SUMMER", "TOP");
const school: ExportSchool = { id: "s1", name: "가경중", year: 2027, products: [pants, tee, shirt].map((p) => ({ product: p })) };
const item = (p: typeof shirt, size: string, extra: Partial<ExportStudent["orders"][number]["items"][number]> = {}) => ({
  quantity: 1, supportedQty: 1, unitPrice: 30000, receivedQty: 0, nameTagAttachmentQty: 0, fulfillment: "PICKUP" as const,
  alteration: "NOT_REQUIRED" as const, alterationNote: null, nameTag: "NOT_REQUIRED" as const, stock: "UNCHECKED" as const, sku: { size, product: p }, ...extra,
});
const student = (name: string, orders: ExportStudent["orders"]): ExportStudent => ({
  id: `id-${name}`, name, gender: "남", birthDate: new Date("2014-03-01T00:00:00+09:00"), admissionYear: 2027, admissionGrade: 1, previousSchool: "복대초",
  heightCm: 150, weightKg: 45, phone: null, guardianPhone: "01012345678", createdAt: new Date("2026-12-10T10:00:00+09:00"), admittedAt: null, schoolId: "s1", orders,
});

describe("addSchoolSheet", () => {
  it("학교 품목을 열로, 학생 한 줄에 사이즈·상태·결제를 담는다", async () => {
    const wb = new ExcelJS.Workbook();
    addSchoolSheet(wb, school, [
      student("김민승", [{
        orderNumber: "A-1", status: "PARTIALLY_RECEIVED", deliveryAddress: "청주시 1", nameTagBundleQty: 0, nameTagBundlePrice: 0,
        payments: [{ amount: 30000, method: "카드" }],
        items: [
          item(shirt, "130", { receivedQty: 1 }),
          item(shirt, "140", { quantity: 2, supportedQty: 1 }), // 1장 추가 구입 30,000원
          item(pants, "71", { fulfillment: "DELIVERY", stock: "RESERVED", alteration: "PENDING", alterationNote: "기장 2cm" }),
        ],
      }, { orderNumber: "X", status: "CANCELLED", deliveryAddress: null, nameTagBundleQty: 0, nameTagBundlePrice: 0, payments: [], items: [item(tee, "95")] }]),
      student("오연서", []),
    ]);
    // 파일로 썼다 다시 읽어도 같은지(병합·숫자 포함)
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await wb.xlsx.writeBuffer());
    const ws = back.getWorksheet("가경중")!;
    const row = (r: number) => (ws.getRow(r).values as unknown[]).slice(1);
    const col = (h: string) => row(3).indexOf(h) + 1;

    // 동복 셔츠 → 바지 → 하복 상의 (매장 품목 순서)
    expect([...new Set(row(2).slice(17).map((v, k) => v || row(1)[17 + k]))]).toEqual(["셔츠", "바지", "하복 상의", "기타 품목", "결제"]);
    expect(ws.getCell(1, 18).value).toBe("동복");
    expect(ws.getCell(1, 24).value).toBe("하복");

    const kim = ws.getRow(4);
    expect(kim.getCell(18).value).toBe("130\n140");
    expect(kim.getCell(19).value).toBe("1\n2");
    expect(kim.getCell(20).value).toBe("매장 · 수령 완료\n매장 · 확인 전");
    expect(kim.getCell(23).value).toBe("택배 · 수선 대기");
    expect(kim.getCell(24).value).toBeNull(); // 취소 주문 품목은 넣지 않는다
    expect(kim.getCell(col("결제 금액")).value).toBe(30000);
    expect(kim.getCell(col("차액")).value).toBe(0);
    expect(kim.getCell(col("결제 상태")).value).toBe("결제 완료");
    expect(kim.getCell(col("주문번호")).value).toBe("A-1");
    expect(kim.getCell(col("보호자 연락처")).value).toBe("010-1234-5678");
    expect(kim.getCell(col("비고")).value).toBe("바지: 기장 2cm");

    // 주문 없는 학생도 명단에 남는다
    expect(ws.getRow(5).getCell(3).value).toBe("오연서");
    expect(ws.getRow(5).getCell(col("결제 금액")).value).toBeNull();
  });
});
