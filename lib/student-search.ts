import type { Prisma } from "@prisma/client";

// 학생 관리 검색(?q=&school=…). 품목 검색(lib/product-search)과 같은 규칙:
// 검색어는 띄어쓰기로 나눠 단어마다 어느 칸에든 걸리면 되고 모든 단어가 맞아야 한다. 조건은 비어 있으면 무시.
export type StudentSearch = {
  q?: string; school?: string; year?: string; grade?: string; gender?: string; status?: string; from?: string; to?: string;
};
export const STUDENT_STATUSES = { waiting: "입장 대기", admitted: "입장 · 주문 전", ordered: "주문 있음" } as const;
export const STUDENT_GENDERS = ["남", "여", "기타"] as const;

const int = (v?: string) => { const n = Number(v); return v?.trim() && Number.isInteger(n) && n >= 0 ? n : undefined; };
// "2026-12-13" → 그날 0시(한국 시간). 끝 날짜는 그날 끝까지 넣으려고 다음 날 0시 미만으로 쓴다.
const day = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+09:00`) : undefined);
const nextDay = (d: Date) => new Date(d.getTime() + 24 * 60 * 60 * 1000);
const liveOrder: Prisma.OrderWhereInput = { status: { not: "CANCELLED" } };

function wordWhere(word: string): Prisma.StudentWhereInput {
  const has = { contains: word, mode: "insensitive" as const };
  const digits = word.replace(/\D/g, "");
  const n = /^\d+$/.test(word) ? Number(word) : undefined;
  return { OR: [
    { name: has }, { previousSchool: has }, { school: { name: has } },
    { orders: { some: { orderNumber: has } } },
    ...((STUDENT_GENDERS as readonly string[]).includes(word) ? [{ gender: word }] : []),
    // 연락처는 하이픈 없이 저장한다(01012345678). 숫자 3자리 이상이면 학생·보호자 번호 일부로 찾는다
    ...(digits.length >= 3 ? [{ guardianPhone: { contains: digits } }, { phone: { contains: digits } }] : []),
    ...(n !== undefined ? [{ admissionYear: n }, { heightCm: n }, { weightKg: n }] : []),
  ] };
}

export function studentSearchWhere(p: StudentSearch): Prisma.StudentWhereInput {
  const words = p.q?.trim().split(/\s+/).filter(Boolean) ?? [];
  const year = int(p.year), grade = int(p.grade);
  const from = day(p.from), to = day(p.to);
  const and: Prisma.StudentWhereInput[] = [
    ...words.map(wordWhere),
    ...(p.school ? [{ schoolId: p.school }] : []),
    ...(year !== undefined ? [{ admissionYear: year }] : []),
    ...(grade !== undefined ? [{ admissionGrade: grade }] : []),
    ...(p.gender && (STUDENT_GENDERS as readonly string[]).includes(p.gender) ? [{ gender: p.gender }] : []),
    ...(p.status === "waiting" ? [{ admittedAt: null }] : []),
    ...(p.status === "admitted" ? [{ admittedAt: { not: null }, orders: { none: liveOrder } }] : []),
    ...(p.status === "ordered" ? [{ orders: { some: liveOrder } }] : []),
    ...(from || to ? [{ createdAt: { ...(from && { gte: from }), ...(to && { lt: nextDay(to) }) } }] : []),
  ];
  return and.length ? { AND: and } : {};
}

export const activeStudentFilters = (p: StudentSearch) =>
  (["q", "school", "year", "grade", "gender", "status", "from", "to"] as const).filter((k) => p[k]?.trim()).length;
