import type { GarmentPart, PatternGender, Prisma, Season } from "@prisma/client";
import { genderLabel, partLabel, seasonLabel } from "./presentation";

// 품목 관리 검색(?q=&school=…). 검색어는 띄어쓰기로 나눠 단어마다 어느 칸에든 걸리면 되고, 모든 단어가 맞아야 한다(AND of OR).
// 조건(select)은 비어 있으면 무시하고, 고른 것끼리 모두 만족해야 한다.
export type ProductSearch = {
  q?: string; school?: string; year?: string; category?: string; itemType?: string;
  season?: string; part?: string; gender?: string; status?: string; min?: string; max?: string;
  pattern?: string; // 패턴 id — 패턴 관리의 '품목 N개'에서 넘어온다
};
export const PRODUCT_STATUSES = { unassigned: "학교 미지정", noSku: "사이즈 없음", supported: "지원 품목" } as const;

const reverse = <K extends string>(labels: Record<K, string>) => (word: string) => (Object.keys(labels) as K[]).filter((k) => labels[k] === word);
const seasonOf = reverse<Season>(seasonLabel);
const partOf = reverse<GarmentPart>(partLabel);
const genderOf = reverse<PatternGender>(genderLabel);
const pick = <T extends string>(value: string | undefined, labels: Record<T, string>) => (value && value in labels ? (value as T) : undefined);
const won = (v?: string) => { const n = Number(v?.replace(/[,원\s]/g, "")); return v?.trim() && Number.isInteger(n) && n >= 0 ? n : undefined; };

function wordWhere(word: string): Prisma.ProductWhereInput {
  const has = { contains: word, mode: "insensitive" as const };
  const n = /^\d+$/.test(word) ? Number(word) : undefined;
  return { OR: [
    { name: has }, { category: has }, { itemType: has }, { pattern: { name: has } },
    { skus: { some: { OR: [{ size: has }, { code: has }] } } },
    { schools: { some: { school: { name: has } } } },
    ...(n !== undefined ? [{ schools: { some: { OR: [{ price: n }, { school: { year: n } }] } } }] : []),
    ...seasonOf(word).map((season) => ({ pattern: { season } })),
    ...partOf(word).map((part) => ({ pattern: { part } })),
    ...genderOf(word).map((gender) => ({ OR: [{ pattern: { gender } }, { schools: { some: { gender } } }] })),
  ] };
}

export function productSearchWhere(p: ProductSearch): Prisma.ProductWhereInput {
  const words = p.q?.trim().split(/\s+/).filter(Boolean) ?? [];
  const year = won(p.year);
  const min = won(p.min), max = won(p.max);
  // 학교·학년도·가격은 같은 학교 연결 한 줄에서 함께 맞아야 한다(A학교 가격이 아니라 고른 학교의 가격)
  const link: Prisma.SchoolProductWhereInput = {
    ...(p.school && { schoolId: p.school }),
    ...(year !== undefined && { school: { year } }),
    ...((min !== undefined || max !== undefined) && { price: { ...(min !== undefined && { gte: min }), ...(max !== undefined && { lte: max }) } }),
  };
  const season = pick(p.season, seasonLabel), part = pick(p.part, partLabel), gender = pick(p.gender, genderLabel);
  const and: Prisma.ProductWhereInput[] = [
    ...words.map(wordWhere),
    ...(Object.keys(link).length ? [{ schools: { some: link } }] : []),
    ...(p.category ? [{ category: p.category }] : []),
    ...(p.itemType ? [{ itemType: p.itemType }] : []),
    ...(p.pattern ? [{ patternId: p.pattern }] : []),
    ...(season || part || gender ? [{ pattern: { ...(season && { season }), ...(part && { part }), ...(gender && { gender }) } }] : []),
    ...(p.status === "unassigned" ? [{ schools: { none: {} } }] : []),
    ...(p.status === "noSku" ? [{ skus: { none: {} } }] : []),
    ...(p.status === "supported" ? [{ schools: { some: { ...link, supportedQty: { gt: 0 } } } }] : []),
  ];
  return and.length ? { AND: and } : {};
}

// 지금 걸린 조건 수(초기화 버튼·안내용). 페이지 번호는 조건이 아니다.
export const activeFilters = (p: ProductSearch) =>
  (["q", "school", "year", "category", "itemType", "season", "part", "gender", "status", "min", "max", "pattern"] as const).filter((k) => p[k]?.trim()).length;
