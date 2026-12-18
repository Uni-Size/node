import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { audit, clientIp } from "@/lib/admin-api";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addSchoolSheet } from "@/lib/student-export";
import { studentSearchWhere } from "@/lib/student-search";

// 학생 관리 엑셀 다운로드: 화면과 같은 검색 조건으로, 학교마다 시트 하나(학생 한 줄 = 개인정보 · 품목별 사이즈/상태 · 결제).
// 학생 개인정보를 통째로 내려받으니 최고 관리자만 받고, 받을 때마다 접속기록(누가·언제·어디서·어떤 조건)을 남긴다.
const product = { select: { id: true, name: true, category: true, itemType: true, pattern: { select: { season: true, part: true, gender: true } } } };

export async function GET(request: Request) {
  // 어드민 레이아웃은 라우트 핸들러를 감싸지 않으니 여기서 직접 확인한다
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ message: "최고 관리자만 내려받을 수 있습니다." }, { status: 403 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const students = await prisma.student.findMany({
    where: studentSearchWhere(params),
    orderBy: [{ name: "asc" }, { createdAt: "asc" }],
    select: {
      id: true, name: true, gender: true, birthDate: true, admissionYear: true, admissionGrade: true, previousSchool: true, heightCm: true, weightKg: true,
      phone: true, guardianPhone: true, createdAt: true, admittedAt: true, schoolId: true,
      orders: {
        where: { status: { notIn: ["DRAFT", "CANCELLED"] } }, orderBy: { createdAt: "asc" },
        select: {
          orderNumber: true, status: true, deliveryAddress: true, nameTagBundleQty: true, nameTagBundlePrice: true,
          payments: { select: { amount: true, method: true } },
          items: { select: {
            quantity: true, supportedQty: true, unitPrice: true, receivedQty: true, nameTagAttachmentQty: true, fulfillment: true,
            alteration: true, alterationNote: true, nameTag: true, stock: true, sku: { select: { size: true, product } },
          } },
        },
      },
    },
  });
  const schoolIds = [...new Set([...students.map((s) => s.schoolId), ...(params.school ? [params.school] : [])])];
  const schools = await prisma.school.findMany({
    where: { id: { in: schoolIds } }, orderBy: [{ year: "desc" }, { name: "asc" }],
    select: { id: true, name: true, year: true, products: { select: { product } } },
  });
  await audit(admin.id, "STUDENTS_EXPORTED", "Page", "/admin/students/export", { ...params, rows: students.length, ip: await clientIp() });

  const wb = new ExcelJS.Workbook();
  for (const school of schools) addSchoolSheet(wb, school, students.filter((s) => s.schoolId === school.id));
  if (!schools.length) wb.addWorksheet("학생 없음").addRow(["조건에 맞는 학생이 없습니다."]);
  const body = await wb.xlsx.writeBuffer();

  const name = `학생관리_${schools.length === 1 ? schools[0].name : "학교별"}_${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })}.xlsx`;
  return new NextResponse(body, { headers: {
    "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
  } });
}
