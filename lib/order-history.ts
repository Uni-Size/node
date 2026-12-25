import type { WorkStatus } from "@prisma/client";
import { workStatusLabel } from "./presentation";

// 주문 상세 '변경 이력': 감사 로그(주문·품목) 한 줄을 사람이 읽는 글로 바꾼다.
// itemName: 품목 id → "자켓 95" (지워진 품목이면 없음)
type Meta = { amount?: number; method?: string; itemIds?: string[]; receiverName?: string; customerConfirmed?: boolean; byStaff?: boolean;
  type?: "alteration" | "nameTag"; status?: WorkStatus; added?: unknown[]; changed?: unknown[] };

const fixed: Record<string, string> = {
  ORDER_APPROVED: "승인", ORDER_PREPARING: "준비 중으로", ORDER_READY: "수령 가능으로", ORDER_CANCELLED: "주문 취소",
  ORDER_ALL_DELIVERY: "일괄 택배로", ORDER_ALL_PICKUP: "일괄 매장 수령으로",
  ORDER_DELIVERY_ADDRESS: "배송지 변경", CUSTOMER_DELIVERY_ADDRESS: "학부모 배송지 변경",
  ITEM_RESERVED: "재고 예약", ITEM_IN_STOCK: "재고 있음", ITEM_DELIVERY: "택배로", ITEM_PICKUP: "매장 수령으로",
  ITEM_UNRECEIVED: "수령 취소", CUSTOMER_ITEM_EXCHANGED: "학부모 사이즈 교환", CUSTOMER_ITEM_ADDED: "학부모 품목 추가",
};
const won = (n?: number) => (n == null ? "" : ` ${n.toLocaleString("ko-KR")}원`);

export function describeLog(action: string, metadata: unknown, itemName: (id: string) => string | undefined): string {
  const m = (metadata ?? {}) as Meta;
  const items = (m.itemIds ?? []).map((id) => itemName(id) ?? "지워진 품목").join(", ");
  switch (action) {
    case "ORDER_SUBMITTED": return m.byStaff ? "주문 접수(스태프)" : "주문 제출";
    case "ORDER_RECEIVED":
    case "ORDER_PARTIALLY_RECEIVED": return `수령${m.customerConfirmed ? "(학부모 확인)" : ""}${items && ` · ${items}`}`;
    case "ORDER_PAID": return `결제${won(m.amount)}${m.method ? ` · ${m.method}` : ""}`;
    case "ORDER_REFUNDED": return `환불${won(m.amount)}${m.method ? ` · ${m.method}` : ""}`;
    case "PAYMENT_REVERTED": return `결제 되돌림${won(m.amount)}`;
    case "ORDER_ITEMS_EDITED": return `품목 수정 · 추가 ${m.added?.length ?? 0} · 변경 ${m.changed?.length ?? 0}`;
    // 지금은 명찰 신청·취소만 남는다. 진행도(작업 중·완료)와 수선은 예전 기록.
    case "WORK_UPDATED": if (m.type === "nameTag" && (m.status === "PENDING" || m.status === "NOT_REQUIRED")) return m.status === "PENDING" ? "명찰 부착 신청" : "명찰 신청 취소";
      return `${m.type === "nameTag" ? "명찰" : "수선"} ${m.status ? workStatusLabel[m.status] : ""}`.trim();
    default: return fixed[action] ?? action;
  }
}
