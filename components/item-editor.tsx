"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { selectClass } from "@/lib/presentation";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { useEditing } from "@/components/edit-lock";

// 받아가기 전 주문 줄: 사이즈·수량을 고쳐 저장하거나 삭제(수량 0으로 저장해도 삭제).
// sizeOnly: 결제를 기록한 줄 — 사이즈만 바꿀 수 있다(수량·삭제는 결제를 되돌린 뒤).
export function ItemEditor({ id, name, skuId, quantity, skus, sizeOnly = false }: { id: string; name: string; skuId: string; quantity: number; skus: { id: string; size: string }[]; sizeOnly?: boolean }) {
  const router = useRouter();
  const [sku, setSku] = useState(skuId);
  const [qty, setQty] = useState(quantity);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const changed = sku !== skuId || qty !== quantity;
  useEditing(changed || saving || refreshing);

  async function save(quantity = qty) {
    if (quantity === 0 && !window.confirm(`${name} 줄을 주문에서 뺄까요?`)) return;
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/order-items/${id}`, { skuId: sku, quantity });
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <span>{name}</span>
        <select value={sku} onChange={(e) => setSku(e.target.value)} aria-label={`${name} 사이즈`} className={selectClass.replace("w-full", "w-20")}>
          {skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
        </select>
        ×
        {sizeOnly ? <b className="px-1">{quantity}</b> : <input type="number" min={0} max={20} value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label={`${name} 수량`} className="w-14 h-9 px-2 text-13 border border-gray-200 rounded-lg" />}
        {changed && <button type="button" onClick={() => save()} disabled={saving || refreshing} className="px-2.5 py-1.5 rounded-md bg-primary-900 text-white text-12 disabled:opacity-50">{saving || refreshing ? "저장 중" : "저장"}</button>}
        {!changed && !sizeOnly && <button type="button" onClick={() => save(0)} disabled={saving || refreshing} className="px-2 py-1.5 rounded-md text-12 text-gray-500 hover:text-red-500 disabled:opacity-50">삭제</button>}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
