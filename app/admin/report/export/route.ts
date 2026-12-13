import { NextResponse } from "next/server";
import { audit, clientIp } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/auth";
import { kstDay, loadOrderReport, paidQty } from "@/lib/order-report";
import { genderLabel, orderStatusLabel } from "@/lib/presentation";
import { loadSchoolFilter } from "@/lib/school-filter";
import { periodOf } from "@/lib/stock-report";

// 주문 리포트 엑셀 다운로드: 화면과 같은 조건(학교·집계 기간)으로 주문 품목마다 한 줄.
// 학생 개인정보를 통째로 내려받으니 최고 관리자만 받고, 받을 때마다 접속기록(누가·언제·어디서·어떤 조건)을 남긴다.
// ponytail: 예약 현황과 같은 CSV(UTF-8 BOM). 시트 나누기·서식이 필요해지면 xlsx 라이브러리로.
const cell = (v: string | number | null) => (v === null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const time = (d: Date) => d.toLocaleString("sv-SE", { timeZone: "Asia/Seoul" });

export async function GET(request: Request) {
  // 어드민 레이아웃은 라우트 핸들러를 감싸지 않으니 여기서 직접 확인한다
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ message: "최고 관리자만 내려받을 수 있습니다." }, { status: 403 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const { schools, school } = await loadSchoolFilter(params.school);
  const { rows } = await loadOrderReport(school ? [school] : schools, periodOf(params));
  await audit(admin.id, "REPORT_EXPORTED", "Page", "/admin/report/export", { ...params, rows: rows.length, ip: await clientIp() });

  const lines: (string | number | null)[][] = [["주문번호", "주문일시", "주문일", "주문 상태", "학교", "학생", "성별", "키(cm)", "몸무게(kg)", "분류", "제품", "사이즈", "수량", "지원 수량", "구입 수량", "단가", "학생 결제액", "수령 수량"]];
  for (const { order: o, item: i } of rows)
    lines.push([o.orderNumber, time(o.createdAt), kstDay(o.createdAt), orderStatusLabel[o.status], o.student.school.name, o.student.name,
      genderLabel[o.student.gender as keyof typeof genderLabel] ?? o.student.gender, o.student.heightCm, o.student.weightKg,
      i.sku.product.category, i.sku.product.name, i.sku.size, i.quantity, i.supportedQty, paidQty(i), i.unitPrice, paidQty(i) * i.unitPrice, i.receivedQty]);
  const csv = "﻿" + lines.map((l) => l.map(cell).join(",")).join("\r\n");

  const name = `주문리포트_${school?.name ?? "전체학교"}_${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })}.csv`;
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
}
