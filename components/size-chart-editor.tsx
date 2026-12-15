"use client";

import { useEffect, useRef, useState, type ClipboardEvent } from "react";
import { Plus, X } from "lucide-react";
import { bySize, formatSizeChart, type SizeRow } from "../lib/size-chart";

// 패턴의 키·몸무게 추천 사이즈표를 표로 고친다. 저장은 서버가 읽는 줄글(name="sizeChart")로 보낸다:
// 한 줄에 "사이즈 키최소-키최대 [몸무게최소-몸무게최대]" (lib/size-chart.ts parseSizeChart).
// id: 정렬로 줄이 움직여도 입력칸(커서)이 그 줄을 따라가게 하는 고정 키
type Row = { id: number; size: string; hMin: string; hMax: string; wMin: string; wMax: string };
let nextId = 0;

const blank = (): Row => ({ id: nextId++, size: "", hMin: "", hMax: "", wMin: "", wMax: "" });
const fromInitial = (rows: SizeRow[]): Row[] =>
  rows.length ? rows.map((r) => ({ id: nextId++, size: r.size, hMin: String(r.heightMin), hMax: String(r.heightMax), wMin: r.weightMin?.toString() ?? "", wMax: r.weightMax?.toString() ?? "" })) : [blank()];
// 작은 사이즈부터(추천이 같은 점수면 큰 사이즈를 고르므로 순서가 중요하다). 사이즈가 빈 줄은 맨 뒤.
const sorted = <T extends Omit<Row, "id">>(rows: T[]) => rows.toSorted((a, b) => (!a.size ? 1 : !b.size ? -1 : bySize(a.size, b.size)));
export const toSizeChartText = (rows: Omit<Row, "id">[]) =>
  sorted(rows).filter((r) => r.size.trim()).map((r) => `${r.size.trim()} ${r.hMin}-${r.hMax}${r.wMin || r.wMax ? ` ${r.wMin}-${r.wMax}` : ""}`).join("\n");
// 엑셀(탭)·줄글("95 150-160 40-50") 붙여넣기: 한 줄 = 사이즈, 키 최소, 키 최대, 몸무게 최소, 몸무게 최대
export const parsePasted = (text: string): Row[] =>
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [size = "", hMin = "", hMax = "", wMin = "", wMax = ""] = l.replace(/\s*[-~]\s*/g, " ").split(/[\s,]+/);
    return { id: nextId++, size, hMin, hMax, wMin, wMax };
  });

export function SizeChartEditor({ initial, fallback }: { initial: SizeRow[]; fallback?: string }) {
  const [rows, setRows] = useState(() => fromInitial(initial));
  const chartText = toSizeChartText(rows);
  const usesFallback = Boolean(fallback) && chartText === formatSizeChart(initial);
  const box = useRef<HTMLDivElement>(null);
  // 모달을 저장 없이 닫거나 추가 후 폼이 초기화되면 표도 처음 값으로
  useEffect(() => {
    const form = box.current?.closest("form");
    const reset = () => setRows(fromInitial(initial));
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [initial]);

  const set = (i: number, key: keyof Row, value: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  const paste = (i: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (!/[\n\t]/.test(text.trim())) return; // 한 칸짜리 값은 그냥 붙여넣기
    e.preventDefault();
    setRows((rs) => {
      const next = sorted([...rs.slice(0, i), ...parsePasted(text), ...rs.slice(i + 1)].filter((r) => r.size));
      return next.length ? next : [blank()];
    });
  };

  const num = "w-14 h-8 px-1.5 text-13 text-center border border-gray-200 rounded-md focus:outline-none focus:border-gray-400";
  return (
    <div ref={box} className="flex flex-col gap-2 text-15 text-gray-700">
      <span>추천 사이즈표 · 키·몸무게 <span className="text-12 text-gray-500">학생 키·몸무게로 주문 화면에서 사이즈를 추천합니다.</span></span>
      {fallback && (
        <p className="text-12 text-gray-500">기본표 · {fallback}. 값을 수정해 저장하면 이 패턴의 추천표로 등록됩니다.</p>
      )}
      <input type="hidden" name="sizeChart" value={usesFallback ? "" : chartText} />
      <div className="overflow-x-auto border border-gray-200 rounded-lg">
        <table className="w-full text-13">
          <thead className="bg-gray-050 text-12 text-gray-600">
            <tr>
              <th className="px-2 py-1.5 text-left font-semibold">사이즈</th>
              <th className="px-2 py-1.5 font-semibold">키 (cm)</th>
              <th className="px-2 py-1.5 font-semibold">몸무게 (kg) <span className="font-normal text-gray-400">선택</span></th>
              <th className="w-8"><span className="sr-only">삭제</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const weight = !!(r.wMin || r.wMax);
              return (
                // 같은 줄 안에서 칸을 옮길 때는 두고, 줄을 벗어나면 사이즈 순으로 정렬
                <tr key={r.id} className="border-t border-gray-100" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setRows(sorted); }}>
                  <td className="px-2 py-1.5">
                    <input value={r.size} onChange={(e) => set(i, "size", e.target.value)} onPaste={paste(i)}
                      aria-label={`${i + 1}번째 줄 사이즈`} placeholder="95" className={`${num} w-16 text-left`} />
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap text-center">
                    <input type="number" min={0} value={r.hMin} onChange={(e) => set(i, "hMin", e.target.value)} onPaste={paste(i)} required={!!r.size} aria-label={`${r.size || i + 1} 키 최소`} placeholder="150" className={num} />
                    <span className="mx-1 text-gray-400">~</span>
                    <input type="number" min={0} value={r.hMax} onChange={(e) => set(i, "hMax", e.target.value)} onPaste={paste(i)} required={!!r.size} aria-label={`${r.size || i + 1} 키 최대`} placeholder="160" className={num} />
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap text-center">
                    <input type="number" min={0} value={r.wMin} onChange={(e) => set(i, "wMin", e.target.value)} onPaste={paste(i)} required={weight} aria-label={`${r.size || i + 1} 몸무게 최소`} placeholder="40" className={num} />
                    <span className="mx-1 text-gray-400">~</span>
                    <input type="number" min={0} value={r.wMax} onChange={(e) => set(i, "wMax", e.target.value)} onPaste={paste(i)} required={weight} aria-label={`${r.size || i + 1} 몸무게 최대`} placeholder="50" className={num} />
                  </td>
                  <td className="pr-1.5 text-center">
                    <button type="button" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [blank()]))} aria-label={`${r.size || i + 1}번째 줄 삭제`} className="p-1 text-gray-400 hover:text-red-600">
                      <X size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={() => setRows((rs) => [...rs, blank()])} className="flex items-center justify-center gap-1 h-8 text-13 text-primary-600 border border-dashed border-gray-300 rounded-lg hover:border-primary-400">
        <Plus size={14} /> 사이즈 추가
      </button>
      <span className="text-12 text-gray-500">사이즈 이름은 품목 사이즈와 같아야 추천됩니다. 사이즈 순으로 자동 정렬되고, 엑셀에서 여러 줄(사이즈·키 최소·최대·몸무게 최소·최대)을 복사해 붙여넣을 수 있어요.</span>
    </div>
  );
}
