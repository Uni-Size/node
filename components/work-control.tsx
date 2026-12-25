"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { WorkStatus } from "@prisma/client";
import { NAME_TAG_ATTACHMENT_PRICE } from "@/lib/name-tags";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

// 명찰 부착 신청·취소. 작업 진행도(시작·완료)는 체크하지 않는다. 신청하면 부착 비용이 주문에 더해진다.
// requestQty: 신청할 수 있는 수량(명찰을 달 수 없는 품목이면 0). readOnly: 수령했거나 끝난 주문.
export function WorkControl({ id, status, label, requestQty, attachmentQty, readOnly = false }: { id: string; status: WorkStatus; label: string; requestQty: number; attachmentQty: number; readOnly?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const requested = status !== "NOT_REQUIRED";
  // 예전에 작업을 시작·완료로 바꿔 둔 명찰은 취소할 수 없다
  const canToggle = !readOnly && (requested ? status === "PENDING" : requestQty > 0);

  async function toggle() {
    if (!requested && !window.confirm(`${label} 명찰 부착 ${requestQty}벌을 신청할까요? 부착 비용 ${(requestQty * NAME_TAG_ATTACHMENT_PRICE).toLocaleString("ko-KR")}원이 주문에 추가됩니다.`)) return;
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/order-items/${id}/work`, { status: requested ? "NOT_REQUIRED" : "PENDING" }, "PATCH");
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 whitespace-nowrap text-12">
        {requested ? <span className="text-gray-700">부착{attachmentQty > 0 && ` ${attachmentQty}벌`}</span> : <span className="text-gray-400">-</span>}
        {canToggle && (
          <button type="button" disabled={saving || refreshing} onClick={toggle} className={`hover:underline disabled:opacity-50 ${requested ? "text-gray-500" : "font-semibold text-primary-600"}`}>
            {requested ? "신청 취소" : "신청"}
          </button>
        )}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
