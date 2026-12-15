import { z } from "zod";

export type SizeRow = { size: string; heightMin: number; heightMax: number; weightMin: number | null; weightMax: number | null };

// 패턴 사이즈표 입력: 한 줄에 한 사이즈, "사이즈 키최소-키최대 [몸무게최소-몸무게최대]".
// 공백·쉼표·탭(엑셀 붙여넣기)으로 구분, 범위는 - 또는 ~. 예) 95 150-160 40-50
const line = /^([^\s,]+)[\s,]+(\d+)\s*[-~]\s*(\d+)(?:[\s,]+(\d+)\s*[-~]\s*(\d+))?$/;

export function parseSizeChart(text: string | undefined): (SizeRow & { sortOrder: number })[] {
  const fail = (message: string) => { throw new z.ZodError([{ code: "custom", path: ["sizeChart"], message }]); };
  const rows = (text ?? "").split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const m = l.match(line);
    if (!m) return fail(`사이즈표 ${i + 1}번째 줄 형식을 확인해주세요. (예: 95 150-160 40-50)`);
    const [heightMin, heightMax] = [Number(m[2]), Number(m[3])];
    const [weightMin, weightMax] = m[4] ? [Number(m[4]), Number(m[5])] : [null, null];
    if (heightMin > heightMax || (weightMin !== null && weightMin > weightMax!)) fail(`사이즈표 ${i + 1}번째 줄: 최소값이 최대값보다 큽니다.`);
    return { size: m[1], heightMin, heightMax, weightMin, weightMax, sortOrder: i };
  });
  if (new Set(rows.map((r) => r.size)).size !== rows.length) fail("사이즈표에 같은 사이즈가 두 번 있습니다.");
  return rows;
}

export const formatSizeChart = (rows: SizeRow[]) =>
  rows.map((r) => `${r.size} ${r.heightMin}-${r.heightMax}${r.weightMin !== null ? ` ${r.weightMin}-${r.weightMax}` : ""}`).join("\n");

// 문자 사이즈 S~6XL. XXL·XXXL은 2XL·3XL과 같은 사이즈로 본다.
const LETTERS = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];
export const normSize = (s: string) => s.trim().toUpperCase().replace(/^(X{2,})L$/, (x) => `${x.length - 1}XL`);
const letterRank = (s: string) => LETTERS.indexOf(normSize(s));
// 숫자 사이즈는 숫자 순("85" < "100"), 문자 사이즈는 XS→6XL 순, 둘이 섞이면 숫자 먼저
export const bySize = (a: string, b: string) => {
  const [ra, rb] = [letterRank(a), letterRank(b)];
  if (ra >= 0 || rb >= 0) return ra < 0 ? -1 : rb < 0 ? 1 : ra - rb;
  return a.localeCompare(b, "ko", { numeric: true });
};

// 패턴에 추천표가 없을 때 쓰는 기본표. 한국 10대 표준 체형(만 13세 남녀 평균) 기준이라 키는 공통, 몸무게로 사이즈를 가른다.
// 근거: 2017 소아청소년 성장도표 BMI·신장 50백분위 + Kwak 외(2021) 허리둘레 추정식 → 기존 허리둘레 사이즈표 구간.
const chart = (lines: string) => {
  const rows = parseSizeChart(lines.trim().split(/\s*\n\s*/).map((line) => line.replace(/^(\S+) /, "$1 135-190 ")).join("\n"));
  // 기존 몸무게 구간을 다음 호수에 적용하고, 최대 호수는 기존 상한까지 담당한다.
  return rows.map((row, index) => ({
    ...row,
    weightMin: rows[index - 1]?.weightMin ?? 0,
    weightMax: index === rows.length - 1 ? row.weightMax : rows[index - 1]?.weightMax ?? row.weightMin,
  }));
};
const CHEST = { 80: "39-44", 85: "44-46", 90: "46-49", 95: "49-59", 100: "59-62", 105: "62-69", 110: "69-76", 115: "76-84", 120: "84-90", 125: "90-98", 130: "98-106", 135: "106-115" };
export const FALLBACK_CHARTS: { name: string; rows: SizeRow[] }[] = [
  { name: "허리 사이즈(62~116)", rows: chart(`62 44-45
    65 45-49
    68 49-52
    71 52-55
    74 55-59
    77 59-62
    80 62-66
    83 66-69
    86 69-73
    89 73-76
    92 76-80
    95 80-84
    98 84-88
    101 88-92
    104 92-96
    107 96-100
    110 100-104
    113 104-108
    116 108-112`) },
  { name: "가슴 사이즈(80~135)", rows: chart(Object.entries(CHEST).map(([s, w]) => `${s} ${w}`).join("\n")) },
  // 문자 사이즈는 가슴 사이즈에 맞춘다: XS=85, S=90, M=95, L=100, XL=105 … 6XL=130
  { name: "문자 사이즈(XS~6XL)", rows: chart(LETTERS.map((l, i) => `${l} ${Object.values(CHEST)[i + 1]}`).join("\n")) },
  { name: "FREE", rows: [{ size: "FREE", heightMin: 0, heightMax: 300, weightMin: null, weightMax: null }] },
];

// 패턴 추천표가 있으면 그것, 없으면 품목 판매 사이즈와 가장 많이 겹치는 기본표(하나도 안 겹치면 없음)
export function chartFor<T extends { size: string }>(own: T[], skuSizes: string[]): { rows: (T | SizeRow)[]; fallback?: string } {
  if (own.length) return { rows: own };
  const have = new Set(skuSizes.map(normSize));
  const hits = (c: { rows: SizeRow[] }) => c.rows.filter((r) => have.has(r.size)).length;
  const best = FALLBACK_CHARTS.reduce((a, c) => (hits(c) > hits(a) ? c : a));
  return hits(best) ? { rows: best.rows, fallback: best.name } : { rows: [] };
}

// 범위를 벗어난 만큼(cm + kg)이 가장 작은 사이즈. 같으면 뒤 줄(큰 사이즈) — 성장을 생각해 크게 권한다.
// rows는 작은 사이즈부터(sortOrder 순).
export function recommendSize(rows: SizeRow[], heightCm: number | null, weightKg: number | null) {
  if (heightCm === null || rows.length === 0) return null;
  const out = (v: number, min: number, max: number) => Math.max(0, min - v, v - max);
  let best: SizeRow | null = null, bestScore = Infinity;
  for (const r of rows) {
    const score = out(heightCm, r.heightMin, r.heightMax) + (weightKg !== null && r.weightMin !== null ? out(weightKg, r.weightMin, r.weightMax!) : 0);
    if (score <= bestScore) { best = r; bestScore = score; }
  }
  return best!.size;
}

// 패턴 사이즈표(없으면 기본표) 중 이 품목에 실제로 있는 사이즈만 놓고 키·몸무게로 추천한다
export function recommendedSku(skus: { id: string; size: string }[], sizes: SizeRow[], heightCm: number | null, weightKg: number | null) {
  const { rows } = chartFor(sizes, skus.map((s) => s.size));
  const have = new Set(skus.map((s) => normSize(s.size)));
  const size = recommendSize(rows.filter((s) => have.has(normSize(s.size))), heightCm, weightKg);
  return size === null ? null : skus.find((s) => normSize(s.size) === normSize(size))?.id ?? null;
}
