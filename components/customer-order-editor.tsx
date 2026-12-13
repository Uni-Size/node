"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { isLengthAlteration } from "@/lib/alteration";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

type Size = { id: string; size: string };
type Line = { id: string; name: string; skuId: string; quantity: number; skus: Size[] };
type Alteration = { id: string; name: string; required: boolean };
type Product = { id: string; name: string; price: number; supportLeft: number; skus: Size[]; alterations: Alteration[] };

const select = "h-10 px-3 text-14 border border-gray-200 rounded-lg bg-white";
const button = "px-3 py-2 rounded-lg bg-primary-900 text-white text-13 font-semibold disabled:opacity-50";
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

// 학부모: 측정 기간에 받아가기 전 품목의 사이즈 교환 + 추가 구입. 수량 줄이기·빼기는 매장에서.
export function CustomerOrderEditor({ orderId, lines, products }: { orderId: string; lines: Line[]; products: Product[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const [productId, setProductId] = useState("");
  const [skuId, setSkuId] = useState("");
  const [qty, setQty] = useState(1);
  const [alts, setAlts] = useState<Record<string, string>>({});
  const product = products.find((p) => p.id === productId);
  const loading = busy || refreshing;

  async function send(url: string, body: object, after?: () => void) {
    setBusy(true);
    setError("");
    try {
      await postJson(url, body);
      after?.();
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const pick = (id: string) => { setProductId(id); setSkuId(""); setQty(1); setAlts(Object.fromEntries((products.find((p) => p.id === id)?.alterations ?? []).filter((a) => a.required).map((a) => [a.id, ""]))); };
  const paid = product ? Math.max(0, qty - product.supportLeft) : 0;

  return (
    <section className="mt-2.5 bg-white p-6">
      <h2 className="text-16 font-bold text-gray-900">사이즈 교환 · 추가 구입</h2>
      <p className="mt-1 text-13 text-gray-500 break-keep">측정 기간에는 받기 전 품목의 사이즈를 바꾸거나 품목을 더할 수 있어요. 수량을 줄이거나 빼려면 매장에 말씀해주세요. 수선이 들어간 품목은 교환·환불할 수 없어요.</p>

      {lines.length > 0 && (
        <ul className="mt-5 flex flex-col gap-2.5">
          {lines.map((l) => {
            const chosen = sizes[l.id] ?? l.skuId;
            return (
              <li key={l.id} className="flex items-center gap-2">
                <span className="flex-1 text-14 text-gray-900">{l.name} <small className="text-gray-500">× {l.quantity}</small></span>
                <select value={chosen} onChange={(e) => setSizes({ ...sizes, [l.id]: e.target.value })} aria-label={`${l.name} 사이즈`} className={select}>
                  {l.skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
                </select>
                <button type="button" disabled={chosen === l.skuId || loading} onClick={() => send(`/api/orders/${orderId}/exchange`, { itemId: l.id, skuId: chosen })} className={button}>교환</button>
              </li>
            );
          })}
        </ul>
      )}

      <form onSubmit={(e) => { e.preventDefault(); send(`/api/orders/${orderId}/add`, { skuId, quantity: qty, alterations: Object.entries(alts).map(([id, note]) => ({ id, note })) }, () => pick("")); }} className="mt-6 pt-5 border-t border-gray-100 flex flex-col gap-3">
        <b className="text-14 font-semibold text-gray-900">추가 구입</b>
        <select value={productId} onChange={(e) => pick(e.target.value)} aria-label="추가할 품목" className={select}>
          <option value="">품목을 선택해주세요</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name} · {won(p.price)}{p.supportLeft > 0 ? ` (지원 ${p.supportLeft}벌 남음)` : ""}</option>)}
        </select>
        {product && (
          <>
            <div className="flex items-center gap-2">
              <select value={skuId} onChange={(e) => setSkuId(e.target.value)} required aria-label="추가할 사이즈" className={`${select} flex-1`}>
                <option value="">사이즈 선택</option>
                {product.skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
              </select>
              <input type="number" min={1} max={20} value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label="추가할 수량" className="w-16 h-10 px-3 text-14 border border-gray-200 rounded-lg" />
              <span className="text-14 text-gray-700">벌</span>
            </div>
            {product.alterations.map((a) => {
              const on = a.id in alts;
              return (
                <div key={a.id} className="flex flex-col gap-1.5">
                  <label className="flex items-center gap-2 text-13 text-gray-700">
                    {a.required ? <span className="text-11 font-semibold text-primary-500">필수</span>
                      : <input type="checkbox" checked={on} onChange={(e) => { const next = { ...alts }; if (e.target.checked) next[a.id] = ""; else delete next[a.id]; setAlts(next); }} />}
                    {a.name}{!a.required && <span className="text-12 text-gray-400">선택</span>}
                  </label>
                  {on && (isLengthAlteration(a.name) ? (
                    <span className="flex items-center gap-2">
                      <input type="number" inputMode="decimal" min={10} max={60} step={0.5} value={alts[a.id]} onChange={(e) => setAlts({ ...alts, [a.id]: e.target.value })} required placeholder="총 길이 예: 38" aria-label={`${a.name} 총 길이(인치)`} className="h-10 flex-1 px-3 text-14 border border-gray-200 rounded-lg" />
                      <span className="text-14 text-gray-700">inch</span>
                    </span>
                  ) : <input value={alts[a.id]} onChange={(e) => setAlts({ ...alts, [a.id]: e.target.value })} required maxLength={100} placeholder="예: 1cm 줄여주세요" aria-label={`${a.name} 수선 내용`} className="h-10 px-3 text-14 border border-gray-200 rounded-lg" />)}
                </div>
              );
            })}
            <p className="text-13 text-gray-600">{paid > 0 ? <>매장에서 <b>{won(paid * product.price)}</b> 결제해요{qty > paid && ` (지원 ${qty - paid}벌 무료)`}</> : "나라 지원으로 무료예요"}</p>
            <button type="submit" disabled={!skuId || qty < 1 || loading} className={`${button} py-3`}>{loading ? "처리 중..." : "주문에 추가"}</button>
          </>
        )}
      </form>
      {error && <div className="mt-3"><ErrorMessage>{error}</ErrorMessage></div>}
    </section>
  );
}
