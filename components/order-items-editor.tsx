"use client";
import type { Season } from "@prisma/client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, Minus, Plus, Trash2, Undo2, X } from "lucide-react";
import { postJson } from "@/lib/api";
import { seasonLabel, selectClass, uniformSeasons } from "@/lib/presentation";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { useEditing } from "@/components/edit-lock";

type Sku = { id: string; size: string };
export type EditorLine = { id: string; name: string; season: Season; skuId: string; quantity: number; unitPrice: number; skus: Sku[]; lock: string | null };
export type EditorProduct = { id: string; name: string; season: Season; price: number; skus: Sku[]; recommendedSkuId?: string | null; supportLeft?: number };
type Draft = { skuId: string; quantity: number; deleted: boolean };
type Add = { key: number; productId: string; skuId: string; quantity: number };

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const sizeOf = (skus: Sku[], id: string) => skus.find((s) => s.id === id)?.size ?? "";

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const btn = "grid place-items-center w-8 h-8 rounded-md border border-gray-200 text-gray-700 disabled:opacity-30";
  return (
    <div className="flex items-center gap-1" role="group" aria-label={`${label} 수량`}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= 1} aria-label="하나 빼기"><Minus size={14} /></button>
      <b className="w-7 text-center text-14">{value}</b>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= 20} aria-label="하나 더하기"><Plus size={14} /></button>
    </div>
  );
}

// 준비 담당 '주문 품목': 평소엔 읽기 전용, [품목 수정]을 누르면 모든 줄을 한꺼번에 고치고(사이즈·수량·삭제·추가)
// 변경 요약을 확인한 뒤 한 번에 저장한다. 수정 중에는 결제·준비 버튼이 막힌다(edit-lock).
// 수선이 들어간 줄·받아간 줄은 잠금(lock = 이유). 금액 변화는 지원 전 상품 금액 기준(지원은 저장 후 다시 나눈다).
export function OrderItemsEditor({ orderId, lines, products, editable }: { orderId: string; lines: EditorLine[]; products: EditorProduct[]; editable: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [adds, setAdds] = useState<Add[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  useEditing(editing);

  const draftOf = (l: EditorLine) => drafts[l.id] ?? { skuId: l.skuId, quantity: l.quantity, deleted: false };
  const patch = (l: EditorLine, p: Partial<Draft>) => setDrafts((d) => ({ ...d, [l.id]: { ...draftOf(l), ...p } }));
  const productOf = (id: string) => products.find((p) => p.id === id)!;

  const changes = lines.flatMap((l) => {
    const d = draftOf(l);
    const quantity = d.deleted ? 0 : d.quantity;
    return d.skuId === l.skuId && quantity === l.quantity ? [] : [{ line: l, skuId: d.skuId, quantity }];
  });
  const summary = [
    ...changes.map(({ line: l, skuId, quantity }) => quantity === 0
      ? `− ${l.name} ${sizeOf(l.skus, l.skuId)} ×${l.quantity}`
      : `${l.name} ${sizeOf(l.skus, l.skuId)}${skuId !== l.skuId ? ` → ${sizeOf(l.skus, skuId)}` : ""} ×${l.quantity}${quantity !== l.quantity ? ` → ×${quantity}` : ""}`),
    ...adds.map((a) => `＋ ${productOf(a.productId).name} ${sizeOf(productOf(a.productId).skus, a.skuId)} ×${a.quantity}`),
  ];
  const delta = changes.reduce((sum, c) => sum + (c.quantity - c.line.quantity) * c.line.unitPrice, 0)
    + adds.reduce((sum, a) => sum + a.quantity * productOf(a.productId).price, 0);

  function cancel() { setDrafts({}); setAdds([]); setError(""); setEditing(false); }
  function addProduct(p: EditorProduct) {
    setAdds((list) => [...list, { key: Date.now() + Math.random(), productId: p.id, skuId: p.recommendedSkuId ?? p.skus[0]?.id ?? "", quantity: 1 }]);
  }
  async function save() {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/orders/${orderId}/items`, {
        changes: changes.map((c) => ({ id: c.line.id, skuId: c.skuId, quantity: c.quantity })),
        adds: adds.map(({ skuId, quantity }) => ({ skuId, quantity })),
      });
      setDrafts({}); setAdds([]); setEditing(false);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const row = "flex flex-wrap items-center gap-2 px-3 py-2.5 border-b border-gray-100 last:border-b-0";
  const renderLine = (l: EditorLine) => {
    const d = draftOf(l);
    const changed = d.deleted || d.skuId !== l.skuId || d.quantity !== l.quantity;
    if (!editing || l.lock) return (
      <div key={l.id} className={row}>
        <span className="text-14 text-gray-900">{l.name} <b>{sizeOf(l.skus, l.skuId)}</b> × {l.quantity}</span>
        {l.lock && <span className="inline-flex items-center gap-1 text-11 text-gray-500"><Lock size={12} />{l.lock}</span>}
        <span className="ml-auto text-13 text-gray-600">{won(l.quantity * l.unitPrice)}</span>
      </div>
    );
    if (d.deleted) return (
      <div key={l.id} className={`${row} bg-red-050`}>
        <span className="text-14 text-gray-400 line-through">{l.name} {sizeOf(l.skus, l.skuId)} × {l.quantity}</span>
        <button type="button" onClick={() => patch(l, { deleted: false })} className="ml-auto inline-flex items-center gap-1 text-13 text-gray-700 hover:underline"><Undo2 size={14} />되돌리기</button>
      </div>
    );
    return (
      <div key={l.id} className={`${row} ${changed ? "bg-primary-050" : ""}`}>
        <span className="text-14 text-gray-900 min-w-24">{l.name}</span>
        <select value={d.skuId} onChange={(e) => patch(l, { skuId: e.target.value })} aria-label={`${l.name} 사이즈`} className={selectClass.replace("w-full", "w-20")}>
          {l.skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
        </select>
        <Stepper value={d.quantity} onChange={(quantity) => patch(l, { quantity })} label={l.name} />
        <span className="ml-auto text-13 text-gray-600">{won(d.quantity * l.unitPrice)}</span>
        <button type="button" onClick={() => patch(l, { deleted: true })} aria-label={`${l.name} 빼기`} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 size={16} /></button>
      </div>
    );
  };
  const renderAdd = (a: Add) => {
    const p = productOf(a.productId);
    const set = (q: Partial<Add>) => setAdds((list) => list.map((x) => (x.key === a.key ? { ...x, ...q } : x)));
    return (
      <div key={a.key} className={`${row} bg-primary-050`}>
        <span className="text-14 text-gray-900 min-w-24">＋ {p.name}</span>
        <select value={a.skuId} onChange={(e) => set({ skuId: e.target.value })} aria-label={`추가할 ${p.name} 사이즈`} className={selectClass.replace("w-full", "w-28")}>
          {p.skus.map((s) => <option key={s.id} value={s.id}>{s.size}{s.id === p.recommendedSkuId ? " (추천)" : ""}</option>)}
        </select>
        <Stepper value={a.quantity} onChange={(quantity) => set({ quantity })} label={p.name} />
        <span className="ml-auto text-13 text-gray-600">{won(a.quantity * p.price)}</span>
        <button type="button" onClick={() => setAdds((list) => list.filter((x) => x.key !== a.key))} aria-label={`추가할 ${p.name} 취소`} className="p-1.5 text-gray-400 hover:text-red-500"><X size={16} /></button>
      </div>
    );
  };

  return (
    <section className="bg-white border border-gray-200 rounded-xl">
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-gray-200">
        <h2 className="text-16 font-semibold text-gray-900">주문 품목</h2>
        {editable && !editing && <button type="button" onClick={() => setEditing(true)} className="px-3 py-1.5 rounded-md border border-primary-900 text-primary-900 text-13 font-semibold">품목 수정</button>}
        {editing && <span className="text-12 text-primary-600 font-semibold">수정 중 · 저장 전에는 결제·준비를 할 수 없어요</span>}
      </div>

      {uniformSeasons.map((season) => {
        const seasonalLines = lines.filter((line) => line.season === season);
        const seasonalAdds = adds.filter((add) => productOf(add.productId).season === season);
        if (!seasonalLines.length && !seasonalAdds.length) return null;
        return (
          <section key={season}>
            <h3 className="bg-gray-050 px-3 py-2 text-13 font-semibold text-gray-700">{seasonLabel[season]}</h3>
            {seasonalLines.map(renderLine)}
            {editing && seasonalAdds.map(renderAdd)}
          </section>
        );
      })}

      {editing && (
        <div className="px-3 py-3 border-t border-gray-200 space-y-3">
          <div>
            <p className="mb-1.5 text-12 font-semibold text-gray-600">품목 추가</p>
            {uniformSeasons.map((season) => {
              const options = products.filter((product) => product.season === season);
              if (!options.length) return null;
              return (
                <div key={season} className="mt-2">
                  <h3 className="mb-1 text-12 font-semibold text-gray-600">{seasonLabel[season]}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {options.map((p) => (
                      <button key={p.id} type="button" onClick={() => addProduct(p)} disabled={p.skus.length === 0} className="px-2.5 py-1.5 rounded-full border border-gray-200 text-12 text-gray-800 hover:border-primary-500 disabled:opacity-40">
                        ＋ {p.name} <span className="text-gray-500">{won(p.price)}</span>
                        {p.recommendedSkuId && <span className="ml-1 text-gray-700">· 추천 {sizeOf(p.skus, p.recommendedSkuId)}</span>}
                        {!!p.supportLeft && <span className="ml-1 text-primary-600">· 지원 {p.supportLeft}벌 남음</span>}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {summary.length > 0 && (
            <div className="p-2.5 rounded-lg bg-gray-050 text-13 text-gray-700">
              <ul className="space-y-0.5">{summary.map((s, n) => <li key={n}>{s}</li>)}</ul>
              <p className="mt-1.5 pt-1.5 border-t border-gray-200 font-semibold text-gray-900">상품 금액 {delta >= 0 ? "+" : "−"}{won(Math.abs(delta))} <span className="font-normal text-12 text-gray-500">· 나라 지원은 저장 후 다시 계산돼요</span></p>
            </div>
          )}
          {error && <ErrorMessage compact>{error}</ErrorMessage>}
          <div className="flex gap-2">
            <button type="button" onClick={cancel} disabled={saving || refreshing} className="flex-1 py-2 rounded-md border border-gray-200 text-13 text-gray-700">취소</button>
            <button type="button" onClick={save} disabled={summary.length === 0 || saving || refreshing} className="flex-[2] py-2 rounded-md bg-primary-900 text-white text-13 font-semibold disabled:opacity-50">
              {saving || refreshing ? "저장 중" : `변경 저장${summary.length ? ` (${summary.length}건)` : ""}`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
