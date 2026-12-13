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

// 품목이 실제로 파는 사이즈 중 학생 키·몸무게에 맞는 SKU(학부모 주문·어드민 품목 추가가 같이 쓴다)
export function recommendedSku(skus: { id: string; size: string }[], sizes: SizeRow[], heightCm: number | null, weightKg: number | null) {
  const have = new Set(skus.map((s) => s.size));
  const size = recommendSize(sizes.filter((s) => have.has(s.size)), heightCm, weightKg);
  return skus.find((s) => s.size === size)?.id ?? null;
}
