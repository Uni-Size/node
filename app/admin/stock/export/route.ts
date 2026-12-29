import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { audit, clientIp } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/auth";
import { loadSchoolFilter } from "@/lib/school-filter";
import { fittingNote, loadReservedNames, loadStockReport, periodOf } from "@/lib/stock-report";
import { addStockSheets } from "@/lib/stock-export";

// 예약 현황 엑셀 다운로드: 화면과 같은 조건(학교·집계 기간), 품목마다 시트 하나에 사이즈별 총·출고·예약 수량과 예약자 명단(재고·주문은 손으로 적는 빈칸).
// 학생 이름(개인정보)이 들어가니 학생 엑셀처럼 최고 관리자만 받고, 받을 때마다 접속기록을 남긴다.
const ymd = (d: Date | null) => (d ? d.toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }) : "?");

export async function GET(request: Request) {
  // 어드민 레이아웃은 라우트 핸들러를 감싸지 않으니 여기서 직접 확인한다
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ message: "최고 관리자만 내려받을 수 있습니다." }, { status: 403 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const { schools, school } = await loadSchoolFilter(params.school);
  const shown = school ? [school] : schools;
  const per = periodOf(params);
  const [{ sections }, names] = await Promise.all([loadStockReport(shown, per), loadReservedNames(shown, per)]);
  await audit(admin.id, "STOCK_EXPORTED", "Page", "/admin/stock/export", { ...params, ip: await clientIp() });

  const basis = per.mode === "all" ? "전체 기간" : per.mode === "custom" ? `주문일 ${per.from ?? "처음"} ~ ${per.to ?? "오늘"}` : null;
  const wb = new ExcelJS.Workbook();
  for (const { school: s, rows } of sections)
    addStockSheets(wb, s, rows, names, [
      `측정 기간 ${s.fittingStartsAt || s.fittingEndsAt ? `${ymd(s.fittingStartsAt)} ~ ${ymd(s.fittingEndsAt)}` : "미정"}`,
      `집계 ${basis ?? fittingNote(s)}`,
      `내려받음 ${new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}`,
    ].join(" / "), sections.length > 1);
  if (!wb.worksheets.length) wb.addWorksheet("주문 없음").addRow(["집계 기간에 주문이 없습니다."]);
  const body = await wb.xlsx.writeBuffer();

  const name = `예약현황_${school?.name ?? "학교별"}_${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })}.xlsx`;
  return new NextResponse(body, { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
  } });
}
