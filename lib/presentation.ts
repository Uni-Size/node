import type { BadgeProps } from "@/components/ui/Badge";
import { GarmentPart, OrderStatus, PatternGender, Season, StockState, WorkStatus } from "@prisma/client";
import type { PaymentState } from "@/lib/orders";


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
// 어드민 결제 기록 방법(결제 기록 폼·API 검증이 같이 쓴다)
export const PAYMENT_METHODS = ["카드", "현금", "계좌이체"] as const;

export const stockLabel: Record<StockState, string> = { UNCHECKED: "확인 전", IN_STOCK: "재고 있음", RESERVED: "예약" };
export const paymentStateLabel: Record<PaymentState, string> = { NONE: "결제 없음", BEFORE: "결제 전", AWAITING: "결제 대기", PAID: "결제 완료", REFUND: "환불 필요" };
export const paymentVariant: Record<PaymentState, BadgeProps["variant"]> = { NONE: "default", BEFORE: "default", AWAITING: "warning", PAID: "success", REFUND: "error" };

// 준비 완료 = 재고 있음 + 수선·명찰 끝남. 저장하지 않고 늘 계산한다(따로 저장하면 재고·작업과 어긋난다 — preparedQty 칸은 더 이상 읽지 않는다).
const busyWork = (s: WorkStatus) => s === "PENDING" || s === "IN_PROGRESS";
export const prepared = (i: { stock: StockState; alteration: WorkStatus; nameTag: WorkStatus }) =>
  i.stock === "IN_STOCK" && !busyWork(i.alteration) && !busyWork(i.nameTag);

// 품목 준비 상태(결제와 따로): 출고 > 준비 완료 > 수선 중·대기 > 재고 확인 상태. 승인 전·취소면 없음.
export function itemState(status: OrderStatus, item: { quantity: number; receivedQty: number; alteration: WorkStatus; nameTag: WorkStatus; stock: StockState }) {
  if (item.receivedQty >= item.quantity) return "출고";
  if (!(RESERVED_STATUSES as readonly OrderStatus[]).includes(status)) return null;
  if (prepared(item)) return "준비 완료";
  if (item.alteration === "IN_PROGRESS") return "수선 중";
  if (item.alteration === "PENDING") return "수선 대기";
  return stockLabel[item.stock];
}
export const itemStateVariant = (s: string): BadgeProps["variant"] =>
  s === "출고" || s === "준비 완료" ? "success" : s === stockLabel.RESERVED ? "warning" : s === "확인 전" ? "default" : "info";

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
export const uniformSeasons = ["WINTER", "SUMMER"] as const;
export const seasonLabel: Record<Season, string> = { WINTER: "동복", SUMMER: "하복" };
export const partLabel: Record<GarmentPart, string> = { TOP: "상의", BOTTOM: "하의" };
export { bySize } from "./size-chart";
// 매장 품목 순서(어드민·주문서 공통): 학생복 → 생활복 → 체육복. 분류끼리 섞이지 않게 분류가 1순위다.
// 분류 안에서는 자켓 → 넥타이 → 리본 → 후드 → 조끼 → 블라우스 → 셔츠 → (생활복 상의) → 치마 → 바지 → 반바지,
// 목록에 없는 종류는 상의면 셔츠 다음, 하의면 바지 다음. 같은 종류는 동복 먼저, 그다음 이름순.
// 생활복 전용 종류(라운드티 등)는 분류를 학생복으로 잘못 넣어도 생활복으로 묶는다. 그 밖의 분류는 맨 뒤에 분류별로.
const ITEM_RANK: Record<string, number> = {
  자켓: 0, 재킷: 0, 넥타이: 1, 리본: 2, 후드: 3, 조끼: 4, 블라우스: 5, 셔츠: 6, 치마: 8, 바지: 9,
  라운드티: 7, 카라긴팔티: 7, 카라반팔티: 7, 반팔: 7, 반바지: 11, // 생활복
};
const LIFE_WEAR_ONLY = new Set(["라운드티", "카라긴팔티", "카라반팔티", "반팔", "반바지"]);
type Sortable = { category: string; itemType: string; name: string; pattern: { part: GarmentPart; season: Season } };
const categoryRank = (p: Sortable) =>
  p.category === "체육복" ? 2 : p.category === "생활복" || LIFE_WEAR_ONLY.has(p.itemType) ? 1 : p.category === "학생복" ? 0 : 3;
const itemRank = (p: Sortable) => ITEM_RANK[p.itemType] ?? (p.pattern.part === "BOTTOM" ? 10 : 7);
export const byProduct = (a: Sortable, b: Sortable) =>
  categoryRank(a) - categoryRank(b)
  || (categoryRank(a) === 3 ? a.category.localeCompare(b.category, "ko") : 0)
  || itemRank(a) - itemRank(b)
  || Number(a.pattern.season === "SUMMER") - Number(b.pattern.season === "SUMMER")
  || a.name.localeCompare(b.name, "ko", { numeric: true });
export const patternLabel = (p: { name: string; gender: PatternGender; season: Season; part: GarmentPart }) => `${p.name} · ${partLabel[p.part]} · ${genderLabel[p.gender]} · ${seasonLabel[p.season]}`;
export const workStatusLabel: Record<WorkStatus, string> = { NOT_REQUIRED: "없음", PENDING: "대기", IN_PROGRESS: "작업 중", DONE: "완료" };
export const workVariant: Record<WorkStatus, BadgeProps["variant"]> = { NOT_REQUIRED: "default", PENDING: "warning", IN_PROGRESS: "info", DONE: "success" };
