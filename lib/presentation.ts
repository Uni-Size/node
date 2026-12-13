import type { BadgeProps } from "@/components/ui/Badge";
import { GarmentPart, OrderStatus, PatternGender, Season, StockState, WorkStatus } from "@prisma/client";
import type { PaymentState } from "@/lib/orders";

// 택배 품목이 하나라도 있으면 주문당 한 번 붙는 택배비
export const SHIPPING_FEE = 4000;

export const orderStatusLabel: Record<OrderStatus, string> = {
  DRAFT: "작성 중", PENDING_APPROVAL: "승인 대기", APPROVED: "승인 완료",
  PREPARING: "준비 중", READY: "수령 가능",
  PARTIALLY_RECEIVED: "일부 수령", RECEIVED: "수령 완료", CANCELLED: "취소",
};

// 승인 후 받아가기 전까지는 예약, 받아가면 출고. 예약 현황 표도 같은 기준으로 센다.
export const RESERVED_STATUSES = ["APPROVED", "PREPARING", "READY", "PARTIALLY_RECEIVED"] as const satisfies OrderStatus[];
// 주문 상세 담당 탭을 기억하는 쿠키(components/order-tabs가 쓰고 주문 상세가 읽는다)
export const ORDER_TAB_COOKIE = "unisize_order_tab";

// 환불 방법(환불 기록 폼·API 검증이 같이 쓴다)
export const REFUND_METHODS = ["카드 취소", "현금", "계좌이체"] as const;

export const stockLabel: Record<StockState, string> = { UNCHECKED: "확인 전", IN_STOCK: "재고 있음", RESERVED: "예약(입고 대기)" };
export const paymentStateLabel: Record<PaymentState, string> = { NONE: "결제 없음", BEFORE: "결제 전", AWAITING: "결제 대기", PAID: "결제 완료", REFUND: "환불 필요" };
export const paymentVariant: Record<PaymentState, BadgeProps["variant"]> = { NONE: "default", BEFORE: "default", AWAITING: "warning", PAID: "success", REFUND: "error" };

// 품목 준비 상태(결제와 따로): 출고 > 준비 완료 > 수선 중·대기 > 재고 확인 상태. 승인 전·취소면 없음.
export function itemState(status: OrderStatus, item: { quantity: number; receivedQty: number; preparedQty: number; alteration: WorkStatus; stock: StockState }) {
  if (item.receivedQty >= item.quantity) return "출고";
  if (!(RESERVED_STATUSES as readonly OrderStatus[]).includes(status)) return null;
  if (item.preparedQty >= item.quantity) return "준비 완료";
  if (item.alteration === "IN_PROGRESS") return "수선 중";
  if (item.alteration === "PENDING") return "수선 대기";
  return stockLabel[item.stock];
}
export const itemStateVariant = (s: string): BadgeProps["variant"] =>
  s === "출고" || s === "준비 완료" ? "success" : s === "예약(입고 대기)" ? "warning" : s === "확인 전" ? "default" : "info";

/** 주문 상태 → Badge variant. 승인 대기만 주의(warning), 진행 중은 info, 수령 단계는 success. */
export function statusVariant(status: OrderStatus): BadgeProps["variant"] {
  switch (status) {
    case "PENDING_APPROVAL": return "warning";
    case "APPROVED": case "PREPARING": return "info";
    case "READY": case "PARTIALLY_RECEIVED": case "RECEIVED": return "success";
    case "CANCELLED": return "error";
    default: return "default";
  }
}

// 어드민 폼의 네이티브 select (Input size="sm"과 같은 높이)
export const selectClass = "w-full h-9 px-2.5 text-13 text-gray-700 border border-gray-200 rounded-lg bg-transparent focus:outline-none focus:border-gray-400";

export const genderLabel: Record<PatternGender, string> = { MALE: "남", FEMALE: "여", UNISEX: "공용" };
export const seasonLabel: Record<Season, string> = { WINTER: "동복", SUMMER: "하복" };
export const partLabel: Record<GarmentPart, string> = { TOP: "상의", BOTTOM: "하의" };
// "95", "100", "76", "M" 같은 사이즈를 숫자 우선으로 정렬
export const bySize = (a: string, b: string) => a.localeCompare(b, "ko", { numeric: true });
// 품목 목록 순서: 셔츠·블라우스·카라티류(넥타이·리본 포함) → 하의 → 조끼 → 자켓·후드 → 체육복(상의 → 하의) → 하복 상의 → 하복 하의. 같은 종류끼리는 이름순.
// ponytail: 종류(itemType)는 자유 입력이라 목록에 없는 새 종류는 자켓·후드 뒤·체육복 앞에 붙는다. 새 종류가 생기면 여기에 끼워 넣는다.
const ITEM_ORDER = ["셔츠", "블라우스", "카라긴팔티", "카라반팔티", "라운드티", "반팔", "넥타이", "리본", "바지", "치마", "반바지", "조끼", "자켓", "후드"];
type Sortable = { category: string; itemType: string; name: string; pattern: { season: Season } };
const productRank = (p: Sortable) => {
  if (p.category === "체육복") return ITEM_ORDER.length + 1 + (p.itemType === "하의" ? 1 : 0);
  const i = ITEM_ORDER.indexOf(p.itemType);
  const rank = i < 0 ? ITEM_ORDER.length : i;
  return p.pattern.season === "SUMMER" ? 100 + rank : rank;
};
export const byProduct = (a: Sortable, b: Sortable) =>
  productRank(a) - productRank(b) || a.name.localeCompare(b.name, "ko", { numeric: true });
export const patternLabel = (p: { name: string; gender: PatternGender; season: Season; part: GarmentPart }) => `${p.name} · ${partLabel[p.part]} · ${genderLabel[p.gender]} · ${seasonLabel[p.season]}`;
export const workStatusLabel: Record<WorkStatus, string> = { NOT_REQUIRED: "없음", PENDING: "대기", IN_PROGRESS: "작업 중", DONE: "완료" };
export const workVariant: Record<WorkStatus, BadgeProps["variant"]> = { NOT_REQUIRED: "default", PENDING: "warning", IN_PROGRESS: "info", DONE: "success" };
