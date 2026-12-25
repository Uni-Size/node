"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { postJson } from "@/lib/api";

// amount·paid는 화면에 보이지 않고, 그사이 금액이 바뀌었는지 서버가 확인하는 데만 쓴다.
export function CustomerPaymentConfirmation({ orderId, amount, paid }: { orderId: string; amount: number; paid: number }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  async function confirmPayment() {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/orders/${orderId}/pay`, { amount, paid });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      startTransition(() => router.refresh());
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <p className="text-13 leading-relaxed text-gray-600 break-keep">
        현장 결제를 마친 뒤 학부모가 직접 <strong>결제 완료</strong> 버튼을 눌러주세요.
        버튼을 누르면 주문서의 품목, 사이즈, 수량과 수선·명찰 내역을 확인한 것으로 기록돼요.
      </p>
      <Button type="button" disabled={busy} onClick={confirmPayment}>
        {busy ? "확인 중…" : "결제 완료"}
      </Button>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </div>
  );
}
