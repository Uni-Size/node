import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";

// 승인 후 수령 완료 전: 품목 단위로 작업·준비·수령할 수 있는 주문 상태(일부 수령이면 남은 품목은 예약).
export const OPEN_STATUSES: OrderStatus[] = ["APPROVED", "PREPARING", "PARTIALLY_RECEIVED"];
// 지금 넘겨줄 수 있는 품목: 스태프가 준비 완료 + 아직 안 받음(재고 대신 스태프가 준비 여부로 판단)
export const readyToHand = (i: { preparedQty: number; receivedQty: number; quantity: number }) =>
  i.preparedQty >= i.quantity && i.receivedQty < i.quantity;

// 승인 = 예약. 재고 수량은 따지지 않는다(측정 기간에는 모자라도 받아 두고 나중에 맞춘다).
// 상태 조건부 변경이라 같은 주문을 동시에 두 번 승인해도 한 번만 바뀐다.
export async function approveOrder(orderId: string, actorId?: string) {
  const { count } = await prisma.order.updateMany({ where: { id: orderId, status: "PENDING_APPROVAL" }, data: { status: "APPROVED", approvedAt: new Date() } });
  if (count === 0) throw new Error("승인 대기 주문만 승인할 수 있습니다.");
  await prisma.auditLog.create({ data: { userId: actorId, action: "ORDER_APPROVED", entityType: "Order", entityId: orderId } });
}

// 주문 수정 후 나라 지원 수량을 처음부터 다시 나눈다(앞 줄부터, 품목별 학교 지원 한도까지). 결제 개수는 새 결제 대상을 넘지 않게 줄인다.
export async function resplitSupport(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { student: { select: { schoolId: true } }, items: { orderBy: { id: "asc" }, select: { id: true, quantity: true, paidQty: true, exchangedFromProductId: true, sku: { select: { productId: true } } } } } });
  const limits = await tx.schoolProduct.findMany({ where: { schoolId: order.student.schoolId }, select: { productId: true, supportedQty: true } });
  const split = splitSupported(order.items.map((i) => ({ ...i, productId: i.exchangedFromProductId ?? i.sku.productId })), new Map(limits.map((l) => [l.productId, l.supportedQty])));
  for (const i of split) await tx.orderItem.update({ where: { id: i.id }, data: { supportedQty: i.supportedQty, paidQty: Math.min(i.paidQty, i.quantity - i.supportedQty) } });
}

// 주문 품목마다 나라 지원 수량을 나눈다. 지원 한도는 품목(product) 단위라, 같은 품목이 여러 줄이어도 합쳐서 한도까지만 지원한다.
export function splitSupported<T extends { productId: string; quantity: number }>(items: T[], supportByProduct: Map<string, number>) {
  const left = new Map(supportByProduct);
  return items.map((item) => {
    const supportedQty = Math.min(item.quantity, left.get(item.productId) ?? 0);
    left.set(item.productId, (left.get(item.productId) ?? 0) - supportedQty);
    return { ...item, supportedQty };
  });
}

// 학교 판매 품목 카드가 이 학생에게 보이는지. 학생 성별은 등록 폼 값("남"/"여"/"기타"), "기타"는 모두 본다.
export function visibleTo(productGender: "MALE" | "FEMALE" | "UNISEX", studentGender: string) {
  return productGender === "UNISEX" || studentGender === "기타" || productGender === (studentGender === "여" ? "FEMALE" : "MALE");
}
