import { describe, expect, it, vi } from "vitest";
import { notifyOrderApprovalChanged, orderApprovalStream } from "./order-approval-events";

const decoder = new TextDecoder();
const nextEvent = async (reader: ReadableStreamDefaultReader<Uint8Array>) => {
  const { value } = await reader.read();
  return decoder.decode(value);
};

describe("주문 승인 SSE", () => {
  it("같은 주문을 보는 탭에만 변경을 보내고 스트림을 닫는다", async () => {
    const signal = new AbortController().signal;
    const waiting = vi.fn(async () => true);
    const first = orderApprovalStream("order-a", signal, waiting).getReader();
    const second = orderApprovalStream("order-a", signal, waiting).getReader();
    const other = orderApprovalStream("order-b", signal, waiting).getReader();
    try {
      for (const reader of [first, second, other]) expect(await nextEvent(reader)).toBe(": connected\n\n");
      let otherReceived = false;
      const otherEvent = nextEvent(other).then((value) => {
        otherReceived = true;
        return value;
      });
      notifyOrderApprovalChanged("order-a");
      for (const reader of [first, second]) {
        expect(await nextEvent(reader)).toBe("event: approval-changed\ndata: {}\n\n");
        expect((await reader.read()).done).toBe(true);
      }

      expect(otherReceived).toBe(false);
      notifyOrderApprovalChanged("order-b");
      expect(await otherEvent).toBe("event: approval-changed\ndata: {}\n\n");
      expect(waiting).toHaveBeenCalledTimes(3);
    } finally {
      await Promise.all([first.cancel(), second.cancel(), other.cancel()]);
    }
  });

  it("스트림 연결 전에 승인이 끝난 경우에도 변경을 알린다", async () => {
    const reader = orderApprovalStream("already-approved", new AbortController().signal, async () => false).getReader();
    expect(await nextEvent(reader)).toBe(": connected\n\n");
    expect(await nextEvent(reader)).toBe("event: approval-changed\ndata: {}\n\n");
    expect((await reader.read()).done).toBe(true);
  });

  it("탭 연결이 끊기면 상태 확인 결과를 기다리지 않고 닫힌다", async () => {
    const controller = new AbortController();
    const reader = orderApprovalStream("disconnected", controller.signal, async () => true).getReader();
    expect(await nextEvent(reader)).toBe(": connected\n\n");
    controller.abort();
    expect((await reader.read()).done).toBe(true);
    expect(() => notifyOrderApprovalChanged("disconnected")).not.toThrow();
  });
});
