"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import type { OrderStatus } from "@prisma/client";

// 주문 상태별 다음 처리 버튼. handover: 지금 넘겨줄 수 있는(준비 완료·미수령) 품목 수 —
// 다른 품목이 아직 준비 중이어도 준비된 품목은 먼저 수령 처리(일부 수령)할 수 있다.
// unpaid: 그중 결제가 덜 된 품목 수 — 수령인 이름을 묻기 전에 먼저 막는다(서버도 같은 기준으로 다시 확인).
const next: Partial<Record<OrderStatus, { action: string; label: string }>> = {
  PENDING_APPROVAL: { action: "APPROVE", label: "승인" },
  APPROVED: { action: "PREPARING", label: "준비 시작" },
  PREPARING: { action: "READY", label: "전체 준비 완료" },
  READY: { action: "RECEIVED", label: "수령 처리" },
};
const partial: OrderStatus[] = ["APPROVED", "PREPARING", "PARTIALLY_RECEIVED"];

export function OrderActions({ id, status, handover = 0, unpaid = 0 }: { id: string; status: OrderStatus; handover?: number; unpaid?: number }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function act(action: string) {
    let receiverName: string | undefined;
    if (action === "RECEIVED") {
      if (unpaid > 0) return setError("결제가 남은 품목이 있습니다. 결제를 먼저 처리해주세요.");
      receiverName = window.prompt("수령인 이름을 입력하세요.") ?? undefined;
      if (!receiverName) return;
    }
    setLoading(true);
    setError("");
    try {
      await postJson(action === "APPROVE" ? `/api/orders/${id}/approve` : `/api/orders/${id}/status`, action === "APPROVE" ? {} : { action, receiverName });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const button = (action: string, label: string, primary = true) => (
    <button key={label} onClick={() => act(action)} disabled={loading}
      className={`px-2.5 py-1.5 rounded-md text-12 whitespace-nowrap disabled:opacity-50 ${primary ? "bg-primary-900 text-white" : "border border-primary-900 text-primary-900"}`}>
      {loading ? "처리 중" : label}
    </button>
  );
  const main = next[status];
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-2">
        {main && button(main.action, main.label)}
        {partial.includes(status) && handover > 0 && button("RECEIVED", `준비된 ${handover}개 품목 수령`, !main)}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
