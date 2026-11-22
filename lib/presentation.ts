import type { BadgeProps } from "@/components/ui/Badge";
import { AllocationStatus, GarmentPart, OrderStatus, PatternGender, Season, WorkStatus } from "@prisma/client";

// 택배 품목이 하나라도 있으면 주문당 한 번 붙는 택배비
export const SHIPPING_FEE = 4000;

export const orderStatusLabel: Record<OrderStatus, string> = {
  DRAFT: "작성 중", PENDING_APPROVAL: "승인 대기", APPROVED: "승인 완료",
  ALLOCATED: "재고 배정", PREPARING: "준비 중", READY: "수령 가능",
  PARTIALLY_RECEIVED: "일부 수령", RECEIVED: "수령 완료", CANCELLED: "취소",
};

export function orderItemStatus(item: { preparedQty: number; quantity: number; alteration: WorkStatus; nameTag: WorkStatus; allocation: AllocationStatus }) {
  if (item.preparedQty >= item.quantity) return "준비 완료";
  if (item.alteration === "PENDING" || item.alteration === "IN_PROGRESS") return "수선 중";
  if (item.nameTag === "PENDING" || item.nameTag === "IN_PROGRESS") return "명찰 작업 중";
  if (item.allocation === "BACKORDERED") return "발주 대기";
  if (item.allocation === "ALLOCATED") return "준비 중";
  return "승인 대기";
}

/** 주문 상태 → Badge variant. 승인 대기만 주의(warning), 진행 중은 info, 수령 단계는 success. */
export function statusVariant(status: OrderStatus): BadgeProps["variant"] {
  switch (status) {
    case "PENDING_APPROVAL": return "warning";
    case "APPROVED": case "ALLOCATED": case "PREPARING": return "info";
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
export const patternLabel = (p: { name: string; gender: PatternGender; season: Season; part: GarmentPart }) => `${p.name} · ${partLabel[p.part]} · ${genderLabel[p.gender]} · ${seasonLabel[p.season]}`;
export const workStatusLabel: Record<WorkStatus, string> = { NOT_REQUIRED: "없음", PENDING: "대기", IN_PROGRESS: "작업 중", DONE: "완료" };
export const workVariant: Record<WorkStatus, BadgeProps["variant"]> = { NOT_REQUIRED: "default", PENDING: "warning", IN_PROGRESS: "info", DONE: "success" };
export const allocationLabel: Record<AllocationStatus, string> = { UNALLOCATED: "미배정", ALLOCATED: "배정", BACKORDERED: "발주 대기", RELEASED: "해제" };
export const allocationVariant: Record<AllocationStatus, BadgeProps["variant"]> = { UNALLOCATED: "default", ALLOCATED: "success", BACKORDERED: "warning", RELEASED: "default" };
