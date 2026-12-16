"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

// 품목 하나 수령(출고). 수령인은 묻지 않고 서버가 "어드민 처리"로 남긴다.
// 되돌릴 수 없어서 [수령] → [수령 확인]/[취소] 두 번 누른다.
// blocked: 아직 넘겨줄 수 없는 이유(예: 결제 필요) — 버튼을 끄고 이유를 보여 준다. 판단은 서버 화면이 한다.
export function ReceiveItemButton({ orderId, itemId, blocked }: { orderId: string; itemId: string; blocked?: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  async function receive() {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/orders/${orderId}/status`, { action: "RECEIVED", itemIds: [itemId] });
      setConfirming(false);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const primary = "w-[72px] py-1.5 text-center rounded-md bg-primary-900 text-white text-12 whitespace-nowrap disabled:opacity-30 disabled:cursor-not-allowed";
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="flex items-center gap-2 whitespace-nowrap">
        {confirming ? <>
          <button type="button" onClick={receive} disabled={busy} className={primary}>{busy ? "처리 중" : "수령 확인"}</button>
          <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="text-12 text-gray-500 hover:underline">취소</button>
        </> : <>
          <button type="button" onClick={() => { setError(""); setConfirming(true); }} disabled={!!blocked} title={blocked} className={primary}>수령</button>
          {blocked && <span className="text-12 text-gray-500">{blocked}</span>}
        </>}
      </div>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
