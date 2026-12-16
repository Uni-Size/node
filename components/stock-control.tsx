"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { StockState } from "@prisma/client";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

type Next = "IN_STOCK" | "RESERVED";

function useStockSave(id: string) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  async function save(next: Next) {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/order-items/${id}/stock`, { stock: next });
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return { save, error, busy: saving || refreshing };
}

// 재고 확인 토글(있음 / 예약). 확인 전(동복)은 둘 다 꺼져 있고 꼭 하나를 골라야 준비할 수 있다.
// 버튼 폭을 고정해 선택이 바뀌어도(굵기 변화) 칸이 흔들리지 않게 한다. 수령 방법 토글과 같은 모양.
export function StockControl({ id, stock }: { id: string; stock: StockState }) {
  const { save, error, busy } = useStockSave(id);
  const option = (value: Next, text: string) => {
    const on = stock === value;
    return (
      <button type="button" aria-pressed={on} disabled={busy || on} onClick={() => save(value)}
        className={`w-12 py-1 rounded-md text-12 text-center whitespace-nowrap transition-colors ${on ? "bg-white text-gray-900 font-semibold shadow-sm" : "text-gray-500 hover:text-gray-900"}`}>{text}</button>
    );
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <div role="group" aria-label="재고 확인" className="inline-flex p-0.5 rounded-lg bg-gray-100">
        {option("IN_STOCK", "있음")}
        {option("RESERVED", "예약")}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}

// 입고: 예약 품목이 들어오면 재고 있음으로. 예약일 때만 눌린다.
export function ReceiveStockButton({ id, stock }: { id: string; stock: StockState }) {
  const { save, error, busy } = useStockSave(id);
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" disabled={busy || stock !== "RESERVED"} onClick={() => save("IN_STOCK")}
        title={stock === "RESERVED" ? undefined : "예약 품목만 입고할 수 있어요"}
        className="w-12 py-1.5 rounded-md bg-primary-900 text-white text-12 text-center whitespace-nowrap disabled:opacity-30 disabled:cursor-not-allowed">입고</button>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
