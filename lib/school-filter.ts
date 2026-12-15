import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

// 운영·예약 화면 공통 학교 필터(?school=<id>). 목록에 없는 id는 무시하고 전체로 본다.
export async function loadSchoolFilter(param?: string) {
  const schools = await prisma.school.findMany({
    orderBy: [{ year: "desc" }, { name: "asc" }],
    select: { id: true, name: true, year: true, fittingStartsAt: true, fittingEndsAt: true },
  });
  const school = schools.find((s) => s.id === param);
  return { schools, school, schoolId: school?.id };
}

// 측정 종료일은 그날 끝까지. 비어 있으면 null.
export function fittingEnd(s: { fittingEndsAt: Date | null }) {
  if (!s.fittingEndsAt) return null;
  const end = new Date(s.fittingEndsAt);
  end.setUTCHours(23, 59, 59, 999);
  return end;
}

// 측정 기간(시작일 ~ 종료일 그날 끝) 안에 들어온 주문만. 학교마다 기간이 달라 학교별 조건을 OR로 묶는다.
// 시작일·종료일 중 비어 있는 쪽은 열어 둔다(둘 다 비면 그 학교 주문 전부).
export function inFittingPeriod(schools: { id: string; fittingStartsAt: Date | null; fittingEndsAt: Date | null }[]): Prisma.OrderWhereInput {
  return {
    OR: schools.map((s) => {
      const end = fittingEnd(s);
      const createdAt = { ...(s.fittingStartsAt && { gte: s.fittingStartsAt }), ...(end && { lte: end }) };
      return { student: { schoolId: s.id }, ...(Object.keys(createdAt).length > 0 && { createdAt }) };
    }),
  };
}

// 학생 등록을 받는지: 시작일·종료일 중 설정된 쪽만 본다(둘 다 비면 항상 받음). 종료일은 그날 끝까지.
export function registrationOpen(s: { fittingStartsAt: Date | null; fittingEndsAt: Date | null }, now = new Date()) {
  const end = fittingEnd(s);
  return (!s.fittingStartsAt || s.fittingStartsAt <= now) && (!end || now <= end);
}

// 측정 기간 안인지(오늘 기준). 기간이 비어 있으면 false.
export function isFittingNow(s: { fittingStartsAt: Date | null; fittingEndsAt: Date | null }, now = new Date()) {
  const end = fittingEnd(s);
  if (!s.fittingStartsAt || !end) return false;
  return s.fittingStartsAt <= now && now <= end;
}
