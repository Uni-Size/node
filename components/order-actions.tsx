"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import type { OrderStatus } from "@prisma/client";

// 주문 승인 버튼. 준비는 재고 확인·작업 완료로 자동, 수령은 품목 단위(components/receive-item-button).
export function OrderActions({ id, status }: { id: string; status: OrderStatus }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function approve() {
    setLoading(true);
    setError("");
    try {
      await postJson(`/api/orders/${id}/approve`, {});
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  if (status !== "PENDING_APPROVAL") return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <button onClick={approve} disabled={loading} className="px-2.5 py-1.5 rounded-md text-12 whitespace-nowrap disabled:opacity-50 bg-primary-900 text-white">
        {loading ? "처리 중" : "승인"}
      </button>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
