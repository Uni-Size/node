"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function OrderApprovalRefresh({ orderId }: { orderId: string }) {
  const router = useRouter();
  useEffect(() => {
    const events = new EventSource(`/api/orders/${orderId}/approval-events`);
    events.addEventListener("approval-changed", () => {
      events.close();
      router.refresh();
    });
    return () => events.close();
  }, [orderId, router]);

  return null;
}
