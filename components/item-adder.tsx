"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { selectClass } from "@/lib/presentation";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { useEditing } from "@/components/edit-lock";

type Product = { id: string; name: string; price: number; skus: { id: string; size: string }[] };

// 스태프가 주문에 품목을 더한다: 품목 → 사이즈 → 수량 → 추가. 같은 사이즈 줄이 결제 전이면 수량이 늘어난다.
export function ItemAdder({ orderId, products }: { orderId: string; products: Product[] }) {
  const router = useRouter();
  const [productId, setProductId] = useState("");
  const [skuId, setSkuId] = useState("");
  const [qty, setQty] = useState(1);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const product = products.find((p) => p.id === productId);
  useEditing(!!productId || saving || refreshing);

  async function add() {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/orders/${orderId}/items`, { skuId, quantity: qty });
      setProductId(""); setSkuId(""); setQty(1);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 p-3 bg-white border border-gray-200 rounded-xl">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-13 font-semibold text-gray-700 mr-1">품목 추가</span>
        <select value={productId} onChange={(e) => { setProductId(e.target.value); setSkuId(""); }} aria-label="추가할 품목" className={selectClass.replace("w-full", "w-40")}>
          <option value="">품목 선택</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.price.toLocaleString("ko-KR")}원)</option>)}
        </select>
        <select value={skuId} onChange={(e) => setSkuId(e.target.value)} disabled={!product} aria-label="추가할 사이즈" className={selectClass.replace("w-full", "w-24")}>
          <option value="">사이즈</option>
          {product?.skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
        </select>
        ×
        <input type="number" min={1} max={20} value={qty} onChange={(e) => setQty(Number(e.target.value))} aria-label="추가할 수량" className="w-14 h-9 px-2 text-13 border border-gray-200 rounded-lg" />
        <button type="button" onClick={add} disabled={!skuId || qty < 1 || saving || refreshing} className="px-2.5 py-1.5 rounded-md bg-primary-900 text-white text-12 disabled:opacity-50">{saving || refreshing ? "추가 중" : "추가"}</button>
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
