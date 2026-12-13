type Listener = () => void;

// API 라우트 번들이 달라도 한 앱 프로세스에서 같은 구독 목록을 쓴다.
const runtime = globalThis as typeof globalThis & { orderApprovalListeners?: Map<string, Set<Listener>> };
const listeners = runtime.orderApprovalListeners ??= new Map();

export const awaitingOrderApproval = (status: string) => status === "DRAFT" || status === "PENDING_APPROVAL";

export function notifyOrderApprovalChanged(orderId: string) {
  for (const listener of listeners.get(orderId) ?? []) listener();
}

export function orderApprovalStream(orderId: string, signal: AbortSignal, stillWaiting: () => Promise<boolean>) {
  const encoder = new TextEncoder();
  let cleanup: () => void;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const subscribers = listeners.get(orderId) ?? new Set<Listener>();
      let closed = false;
      const keepAlive = setInterval(() => send(": keep-alive\n\n"), 20_000);

      function send(message: string) {
        if (!closed) controller.enqueue(encoder.encode(message));
      }

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(keepAlive);
        signal.removeEventListener("abort", close);
        subscribers.delete(changed);
        if (subscribers.size === 0) listeners.delete(orderId);
      };

      function close() {
        if (closed) return;
        cleanup();
        controller.close();
      }

      function changed() {
        send("event: approval-changed\ndata: {}\n\n");
        close();
      }

      subscribers.add(changed);
      listeners.set(orderId, subscribers);
      signal.addEventListener("abort", close, { once: true });
      if (signal.aborted) return close();
      send(": connected\n\n");

      // 구독 직전에 상태가 바뀌었거나 연결이 끊겼던 경우에도 현재 상태를 한 번 확인한다.
      void stillWaiting().then((waiting) => {
        if (!waiting && !closed) changed();
      }).catch((error) => {
        if (closed) return;
        cleanup();
        controller.error(error);
      });
    },
    cancel() { cleanup(); },
  });
}
