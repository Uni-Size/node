"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { StockState } from "@prisma/client";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

type Next = "IN_STOCK" | "RESERVED";

// 누르면 화면에 바로 반영(낙관적)하고, 저장과 새로고침이 끝날 때까지 busy. 실패하면 서버 값으로 돌아간다.
function useStockSave(id: string, stock: StockState) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [shown, setShown] = useOptimistic(stock);
  const [busy, startTransition] = useTransition();
  function save(next: Next) {
    setError("");
    startTransition(async () => {
      setShown(next);
      try {
        await postJson(`/api/order-items/${id}/stock`, { stock: next });
        startTransition(() => router.refresh());
      } catch (err) {
        setError((err as Error).message);
      }
    });
  }
  return { save, error, busy, shown };
}

const Spinner = ({ className = "" }: { className?: string }) => (
  <span aria-hidden className={`size-3 rounded-full border-2 border-current border-t-transparent animate-spin ${className}`} />
);

// 재고 확인 토글(있음 / 예약). 확인 전(동복)은 둘 다 꺼져 있고 꼭 하나를 골라야 준비할 수 있다.
// 버튼 폭을 고정해 선택이 바뀌어도(굵기 변화) 칸이 흔들리지 않게 한다. 수령 방법 토글과 같은 모양.
export function StockControl({ id, stock }: { id: string; stock: StockState }) {
  const { save, error, busy, shown } = useStockSave(id, stock);
  const option = (value: Next, text: string) => {
    const on = shown === value;
    return (
      <button type="button" aria-pressed={on} disabled={busy || on} onClick={() => save(value)}
        className={`w-12 py-1 rounded-md text-12 text-center whitespace-nowrap transition-colors ${on ? "bg-white text-gray-900 font-semibold shadow-sm" : "text-gray-500 hover:text-gray-900"}`}>{text}</button>
    );
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <div role="group" aria-label="재고 확인" aria-busy={busy} className="relative inline-flex p-0.5 rounded-lg bg-gray-100">
        {option("IN_STOCK", "있음")}
        {option("RESERVED", "예약")}
        {busy && <Spinner className="absolute -right-4 top-1/2 -translate-y-1/2 text-gray-500" />}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}

// 입고: 예약 품목이 들어오면 재고 있음으로. 예약일 때만 눌린다.
export function ReceiveStockButton({ id, stock }: { id: string; stock: StockState }) {
  const { save, error, busy, shown } = useStockSave(id, stock);
  return (
    <div className="flex flex-col items-center gap-1">
      <button type="button" disabled={busy || shown !== "RESERVED"} onClick={() => save("IN_STOCK")}
        title={shown === "RESERVED" || busy ? undefined : "예약 품목만 입고할 수 있어요"}
        className={`relative w-12 py-1.5 rounded-md bg-primary-900 text-white text-12 text-center whitespace-nowrap disabled:cursor-not-allowed ${busy ? "" : "disabled:opacity-30"}`}>
        <span className={busy ? "invisible" : undefined}>입고</span>
        {busy && <Spinner className="absolute inset-0 m-auto" />}
      </button>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
