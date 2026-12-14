"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { ModalDialog } from "@/components/ui/ModalDialog";
import type { OrderStatus } from "@prisma/client";
import type { PaymentState } from "@/lib/orders";
import { LOCKED_TITLE, useEditLocked } from "@/components/edit-lock";

// 주문 상태별 다음 처리 버튼. handover: 지금 넘겨줄 수 있는(준비 완료·미수령) 품목 수 —
// 다른 품목이 아직 준비 중이어도 준비된 품목은 먼저 수령 처리(일부 수령)할 수 있다.
// 결제 확인 전에는 수령인 이름을 묻기 전에 수령을 막는다.
const next: Partial<Record<OrderStatus, { action: string; label: string }>> = {
  PENDING_APPROVAL: { action: "APPROVE", label: "승인" },
  APPROVED: { action: "PREPARING", label: "준비 시작" },
  PREPARING: { action: "READY", label: "전체 준비 완료" },
  READY: { action: "RECEIVED", label: "수령 처리" },
};
const partial: OrderStatus[] = ["APPROVED", "PREPARING", "PARTIALLY_RECEIVED"];

export function OrderActions({ id, status, handover = 0, payment = "NONE" }: { id: string; status: OrderStatus; handover?: number; payment?: PaymentState }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);

  // 수령: 결제를 확인한 뒤 수령인 이름 모달을 띄우고, 모달에서 확인하면 act("RECEIVED", 이름)
  function askReceiver() {
    if (payment === "BEFORE" || payment === "AWAITING") return setError("학부모가 결제 완료를 확인한 뒤 수령할 수 있습니다.");
    setError("");
    dialog.current?.showModal();
  }

  async function act(action: string, receiverName?: string) {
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

  // 전체 준비 완료는 품목 추가·수정 중에 막는다(주문 상세에서만 — components/edit-lock)
  const editLocked = useEditLocked();
  const button = (action: string, label: string, primary = true, locked = editLocked && action === "READY") => (
    <button key={label} onClick={() => (action === "RECEIVED" ? askReceiver() : act(action))} disabled={loading || locked} title={locked ? LOCKED_TITLE : undefined}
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
      <ModalDialog dialogRef={dialog} title="수령인 이름" onClose={() => dialog.current?.querySelector("form")?.reset()}>
        <form method="dialog" className="p-6" onSubmit={(e) => { const name = String(new FormData(e.currentTarget).get("receiverName") ?? "").trim(); e.currentTarget.reset(); if (name) act("RECEIVED", name); }}>
          <p className="text-18 font-bold text-gray-900">수령인 이름</p>
          <p className="mt-1 text-13 text-gray-500">교복을 받아가는 분의 이름을 적어주세요.</p>
          <input name="receiverName" required minLength={2} maxLength={30} autoFocus aria-label="수령인 이름" placeholder="예: 홍길동" className="mt-4 w-full h-11 px-3 text-15 border border-gray-200 rounded-lg" />
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className="flex-1 h-11 rounded-lg border border-gray-200 text-14 text-gray-700">취소</button>
            <button type="submit" className="flex-1 h-11 rounded-lg bg-primary-900 text-14 font-semibold text-white">수령 처리</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
