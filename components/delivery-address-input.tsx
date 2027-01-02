"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

// 주문서의 결제 금액 위(학생·스태프 공용): 택배 품목이 있으면 받을 주소를 입력·변경한다.
export function DeliveryAddressInput({ orderId, address }: { orderId: string; address: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(address ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/orders/${orderId}/delivery-address`, { deliveryAddress: value });
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="print:hidden flex flex-col gap-1.5 pb-1">
      <label htmlFor="delivery-address" className={`text-12 font-semibold ${address ? "text-gray-600" : "text-red-500"}`}>{address ? "택배 받을 주소" : "택배 받을 주소를 입력해주세요"}</label>
      <div className="flex gap-2">
        <input id="delivery-address" value={value} onChange={(e) => setValue(e.target.value)} required minLength={5} maxLength={200} autoComplete="street-address"
          placeholder="도로명 주소와 동·호수" className="h-10 min-w-0 flex-1 px-3 text-14 text-gray-900 border border-gray-200 rounded-lg" />
        <button type="submit" disabled={busy || value.trim() === (address ?? "")} className="shrink-0 px-3 rounded-lg bg-primary-900 text-white text-13 font-semibold disabled:opacity-50">{busy ? "저장 중" : address ? "주소 변경" : "저장"}</button>
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </form>
  );
}
