"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { postJson } from "@/lib/api";

export function CustomerPickupConfirmation({ orderId, items }: {
  orderId: string;
  items: { id: string; quantity: number }[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function confirmPickup() {
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/orders/${orderId}/receive`, { items });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      startTransition(() => router.refresh());
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <p className="text-13 text-gray-600">위 품목을 모두 받으신 뒤 아래 버튼을 눌러주세요.</p>
      <Button type="button" size="large" disabled={saving || refreshing} onClick={confirmPickup}>
        {saving || refreshing ? "확인 중…" : "수령 가능 품목을 받았어요"}
      </Button>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </div>
  );
}
