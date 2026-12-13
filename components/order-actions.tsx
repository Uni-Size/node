"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import type { OrderStatus } from "@prisma/client";
import type { PaymentState } from "@/lib/orders";
import { LOCKED_TITLE, useEditLocked } from "@/components/edit-lock";

// 주문 상태별 다음 처리 버튼. handover: 지금 넘겨줄 수 있는(준비 완료·미수령) 품목 수 —
// 다른 품목이 아직 준비 중이어도 준비된 품목은 먼저 수령 처리(일부 수령)할 수 있다.
// payment: 주문 결제 상태 — 결제 대기면 결제 카운터 버튼(due원)을 보이고, 결제가 끝나기 전에는
// 수령인 이름을 묻기 전에 수령을 막는다(서버도 같은 기준으로 다시 확인).
const next: Partial<Record<OrderStatus, { action: string; label: string }>> = {
  PENDING_APPROVAL: { action: "APPROVE", label: "승인" },
  APPROVED: { action: "PREPARING", label: "준비 시작" },
  PREPARING: { action: "READY", label: "전체 준비 완료" },
  READY: { action: "RECEIVED", label: "수령 처리" },
};
const partial: OrderStatus[] = ["APPROVED", "PREPARING", "PARTIALLY_RECEIVED"];

export function OrderActions({ id, status, handover = 0, payment = "NONE", due = 0, showPay = true }: { id: string; status: OrderStatus; handover?: number; payment?: PaymentState; due?: number; showPay?: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function act(action: string) {
    let receiverName: string | undefined;
    if (action === "RECEIVED") {
      if (payment === "BEFORE") return setError("재고 확인이 끝나지 않았습니다. 모든 품목을 확인한 뒤 결제를 받아주세요.");
      if (payment === "AWAITING") return setError("결제가 끝나지 않았습니다. 결제 카운터에서 결제를 먼저 처리해주세요.");
      receiverName = window.prompt("수령인 이름을 입력하세요.") ?? undefined;
      if (!receiverName) return;
    }
    setLoading(true);
    setError("");
    try {
      await postJson(action === "APPROVE" || action === "PAY" ? `/api/orders/${id}/${action === "PAY" ? "pay" : "approve"}` : `/api/orders/${id}/status`, action === "APPROVE" || action === "PAY" ? {} : { action, receiverName });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  // 결제·전체 준비 완료는 품목 추가·수정 중에 막는다(주문 상세에서만 — components/edit-lock)
  const editLocked = useEditLocked();
  const button = (action: string, label: string, primary = true, locked = editLocked && (action === "PAY" || action === "READY")) => (
    <button key={label} onClick={() => act(action)} disabled={loading || locked} title={locked ? LOCKED_TITLE : undefined}
      className={`px-2.5 py-1.5 rounded-md text-12 whitespace-nowrap disabled:opacity-50 ${primary ? "bg-primary-900 text-white" : "border border-primary-900 text-primary-900"}`}>
      {loading ? "처리 중" : label}
    </button>
  );
  const main = next[status];
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex items-center gap-2">
        {showPay && payment === "AWAITING" && button("PAY", `결제 완료 (${due.toLocaleString("ko-KR")}원)`)}
        {main && button(main.action, main.label, !showPay || payment !== "AWAITING")}
        {partial.includes(status) && handover > 0 && button("RECEIVED", `준비된 ${handover}개 품목 수령`, !main)}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
