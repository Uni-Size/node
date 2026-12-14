"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { WorkStatus } from "@prisma/client";
import { NAME_TAG_ATTACHMENT_PRICE } from "@/lib/name-tags";
import { postJson } from "@/lib/api";
import { workStatusLabel, workVariant } from "@/lib/presentation";
import { Badge } from "@/components/ui/Badge";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

type Type = "alteration" | "nameTag";
// 상태별 다음 동작. 수선 요청·내용 수정은 내용을 물어본다.
const actions: Record<WorkStatus, { label: string; to: WorkStatus; muted?: boolean }[]> = {
  NOT_REQUIRED: [{ label: "요청", to: "PENDING" }],
  PENDING: [{ label: "시작", to: "IN_PROGRESS" }, { label: "취소", to: "NOT_REQUIRED", muted: true }],
  IN_PROGRESS: [{ label: "완료", to: "DONE" }],
  DONE: [{ label: "되돌리기", to: "IN_PROGRESS", muted: true }],
};

export function WorkControl({ id, type, status, note, label, nameTagRequestQty = 0, nameTagAttachmentQty = 0 }: { id: string; type: Type; status: WorkStatus; note?: string | null; label: string; nameTagRequestQty?: number; nameTagAttachmentQty?: number }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  async function send(to: WorkStatus, askNote = false) {
    let nextNote: string | undefined;
    if (type === "alteration" && askNote) {
      const input = window.prompt(`${label} 수선 내용을 입력하세요. (예: 바지 기장: 총 길이 38inch)`, note ?? "");
      if (input === null) return;
      nextNote = input;
    }
    if (type === "nameTag" && status === "NOT_REQUIRED" && !window.confirm(`${label} 명찰 부착 ${nameTagRequestQty}벌을 신청할까요? 부착 비용 ${(nameTagRequestQty * NAME_TAG_ATTACHMENT_PRICE).toLocaleString("ko-KR")}원이 주문에 추가됩니다.`)) return;
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/order-items/${id}/work`, { type, status: to, note: nextNote }, "PATCH");
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 whitespace-nowrap">
        {status === "NOT_REQUIRED" ? <span className="text-12 text-gray-400">없음</span> : <Badge size="small" variant={workVariant[status]}>{workStatusLabel[status]}</Badge>}
        {type === "nameTag" && nameTagAttachmentQty > 0 && <span className="text-12 text-gray-600">{nameTagAttachmentQty}벌</span>}
        {(type === "nameTag" && status === "NOT_REQUIRED" && nameTagRequestQty === 0 ? [] : actions[status]).map((a) => (
          <button key={a.label} type="button" disabled={busy} onClick={() => send(a.to, status === "NOT_REQUIRED")}
            className={`text-12 hover:underline disabled:opacity-50 ${a.muted ? "text-gray-500" : "font-semibold text-primary-600"}`}>
            {a.label}
          </button>
        ))}
      </div>
      {type === "alteration" && status !== "NOT_REQUIRED" && (
        <button type="button" disabled={busy} onClick={() => send(status, true)} className="max-w-48 text-left text-12 text-gray-700 hover:underline truncate" title={note ?? "수선 내용 입력"}>
          {note || <span className="text-gray-400">내용 입력</span>}
        </button>
      )}
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
