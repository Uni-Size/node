"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

// 어드민 품목별 수령 방법. 택배로 바꿀 때 주문에 주소가 없으면(또는 주소 변경) 그 자리에서 주소를 받는다.
export function FulfillmentControl({ id, fulfillment, address, editable }: { id: string; fulfillment: "PICKUP" | "DELIVERY"; address: string | null; editable: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [value, setValue] = useState(address ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;
  const delivery = fulfillment === "DELIVERY";

  async function save(next: "PICKUP" | "DELIVERY", deliveryAddress?: string) {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/order-items/${id}/fulfillment`, { fulfillment: next, deliveryAddress });
      setAsking(false);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const label = <span className="text-12 text-gray-700 whitespace-nowrap">{delivery ? "택배" : "매장 수령"}</span>;
  if (!editable) return label;
  if (asking) return (
    <form onSubmit={(e) => { e.preventDefault(); save("DELIVERY", value); }} className="flex flex-col gap-1.5 min-w-56">
      <input value={value} onChange={(e) => setValue(e.target.value)} required minLength={5} maxLength={200} autoFocus aria-label="택배 받을 주소"
        placeholder="도로명 주소와 동·호수" className="h-8 px-2 border border-gray-200 rounded-md text-12" />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy} className="px-2.5 py-1.5 rounded-md bg-primary-900 text-white text-12 disabled:opacity-50">{busy ? "처리 중" : "택배로 저장"}</button>
        <button type="button" onClick={() => setAsking(false)} className="text-12 text-gray-500 hover:underline">취소</button>
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </form>
  );
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-2">
        {label}
        <button type="button" disabled={busy} onClick={() => (delivery ? save("PICKUP") : address ? save("DELIVERY") : setAsking(true))} className="text-12 text-primary-600 hover:underline disabled:opacity-50">
          {busy ? "처리 중" : delivery ? "매장 수령으로" : "택배로"}
        </button>
        {delivery && <button type="button" onClick={() => setAsking(true)} className="text-12 text-gray-500 hover:underline">주소 변경</button>}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
