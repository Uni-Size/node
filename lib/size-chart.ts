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

function parseWaistSizeChart(text: string) {
  const rows: { min: number; max: number; candidates: string[] }[] = [];
  for (const [index, line] of text.split("\n").map((line) => line.trim()).filter(Boolean).entries()) {
    const match = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\s+(\S+(?:\s+\S+)*)$/.exec(line);
    const min = Number(match?.[1]);
    const max = Number(match?.[2]);
    const previous = rows.at(-1);
    if (!match || min < 30 || max > 200 || min >= max || (previous && min < previous.max)) {
      throw new z.ZodError([{ code: "custom", path: ["waistSizeChart"], message: `허리둘레표 ${index + 1}번째 줄의 범위와 순서를 확인해주세요. (예: 66.5-72.5 95)` }]);
    }
    rows.push({ min, max, candidates: match[3].split(/\s+/) });
  }
  return rows;
}

export function validateWaistSizeChart(text: string | undefined) {
  if (text === undefined) return undefined;
  parseWaistSizeChart(text);
  return text.trim();
}

// 추정 허리둘레가 허리둘레표 범위 밖이면 추천이 없다 — 직원이 직접 사이즈를 확인해야 한다.
export const waistOutOfRange = (waistSizeChart: string, waistCm: number | null) =>
  waistCm !== null && !!waistSizeChart && !parseWaistSizeChart(waistSizeChart).some(({ min, max }) => waistCm >= min && waistCm <= max);

export function recommendedSku(skus: { id: string; size: string }[], sizes: SizeRow[], heightCm: number | null, weightKg: number | null, waistSizeChart = "", waistCm: number | null = null) {
  if (waistCm !== null && waistSizeChart) {
    // 맞닿는 범위에서는 큰 쪽 행을 적용한다.
    const row = parseWaistSizeChart(waistSizeChart).findLast(({ min, max }) => waistCm >= min && waistCm <= max);
    const candidate = row?.candidates.findLast((size) => skus.some((sku) => sku.size === size));
    return skus.find((sku) => sku.size === candidate)?.id ?? null;
  }
  const have = new Set(skus.map((s) => s.size));
  const size = recommendSize(sizes.filter((s) => have.has(s.size)), heightCm, weightKg);
  return skus.find((s) => s.size === size)?.id ?? null;
}
