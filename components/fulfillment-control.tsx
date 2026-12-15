"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

// 어드민 품목별 수령 방법 토글. 택배 주소는 주문서의 결제 금액 위에서 입력·변경한다.
export function FulfillmentControl({ id, fulfillment, editable }: { id: string; fulfillment: "PICKUP" | "DELIVERY"; editable: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  async function save(next: "PICKUP" | "DELIVERY") {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/order-items/${id}/fulfillment`, { fulfillment: next });
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!editable) return <span className="text-12 text-gray-700 whitespace-nowrap">{fulfillment === "DELIVERY" ? "택배" : "매장 수령"}</span>;
  const option = (value: "PICKUP" | "DELIVERY", text: string) => {
    const on = fulfillment === value;
    return (
      <button type="button" aria-pressed={on} disabled={busy || on} onClick={() => save(value)}
        className={`px-2.5 py-1 rounded-md text-12 whitespace-nowrap transition-colors ${on ? "bg-white text-gray-900 font-semibold shadow-sm" : "text-gray-500 hover:text-gray-900 disabled:opacity-50"}`}>{text}</button>
    );
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <div role="group" aria-label="수령 방법" className="inline-flex p-0.5 rounded-lg bg-gray-100">
        {option("PICKUP", "매장 수령")}
        {option("DELIVERY", "택배")}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
