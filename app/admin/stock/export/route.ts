import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { genderLabel, partLabel, seasonLabel } from "@/lib/presentation";
import { loadSchoolFilter } from "@/lib/school-filter";
import { loadStockReport, periodOf } from "@/lib/stock-report";

// 예약 현황 엑셀 다운로드: 화면과 같은 조건(학교·집계 기간)으로 학교·품목·사이즈마다 한 줄.
// ponytail: 엑셀이 바로 여는 CSV(UTF-8 BOM). 시트 나누기·서식이 필요해지면 xlsx 라이브러리로.
const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const ymd = (d: Date | null) => (d ? d.toLocaleDateString("sv-SE") : "");

export async function GET(request: Request) {
  // 어드민 레이아웃은 라우트 핸들러를 감싸지 않으니 여기서 직접 확인한다
  if (!(await requireStaff())) return NextResponse.json({ message: "권한이 없습니다." }, { status: 401 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const { schools, school } = await loadSchoolFilter(params.school);
  const { sections } = await loadStockReport(school ? [school] : schools, periodOf(params));

  const lines = [["학교", "연도", "측정 시작", "측정 종료", "시즌", "부위", "품목", "성별", "사이즈", "예약", "출고", "발주"]];
  for (const { school: s, rows } of sections)
    for (const r of rows)
      for (const x of r.sizes)
        lines.push([s.name, String(s.year), ymd(s.fittingStartsAt), ymd(s.fittingEndsAt), seasonLabel[r.season], partLabel[r.part], r.name, genderLabel[r.gender], x.size, String(x.count.reserved), String(x.count.shipped), String(x.count.order)]);
  const csv = "﻿" + lines.map((l) => l.map(cell).join(",")).join("\r\n");

  const name = `예약현황_${school?.name ?? "전체학교"}_${new Date().toLocaleDateString("sv-SE")}.csv`;
  return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
}
