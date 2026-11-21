import { prisma } from "@/lib/prisma";

// 운영·재고 화면 공통 학교 필터(?school=<id>). 목록에 없는 id는 무시하고 전체로 본다.
export async function loadSchoolFilter(param?: string) {
  const schools = await prisma.school.findMany({
    orderBy: [{ year: "desc" }, { name: "asc" }],
    select: { id: true, name: true, year: true, fittingStartsAt: true, fittingEndsAt: true },
  });
  const school = schools.find((s) => s.id === param);
  return { schools, school, schoolId: school?.id };
}

// 측정 기간 안인지(오늘 기준). 기간이 비어 있으면 false.
export function isFittingNow(s: { fittingStartsAt: Date | null; fittingEndsAt: Date | null }, now = new Date()) {
  if (!s.fittingStartsAt || !s.fittingEndsAt) return false;
  const end = new Date(s.fittingEndsAt);
  end.setUTCHours(23, 59, 59, 999);
  return s.fittingStartsAt <= now && now <= end;
}
