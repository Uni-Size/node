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

// 스태프가 품목을 추가·수정·삭제할 수 있는 주문 상태(수령 완료·취소 전). 줄 단위로는 결제·수령 전인 줄만 고친다.
export const EDITABLE_STATUSES: OrderStatus[] = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "PARTIALLY_RECEIVED"];
export const lineLocked = (i: { paidQty: number; receivedQty: number }) => i.paidQty > 0 || i.receivedQty > 0;

// 주문 수정 후 나라 지원 수량을 다시 나눈다(앞 줄부터, 품목별 남은 지원 한도까지).
// 남은 한도 = 학교 지원 수량 − 이 학생의 다른 주문에서 쓴 지원분 − 이 주문의 결제·수령한 줄 지원분.
// 결제·수령한 줄은 지원분을 바꾸지 않는다(돈을 받은 뒤 지원분이 바뀌면 결제 기록이 어긋난다).
export async function resplitSupport(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { studentId: true, student: { select: { schoolId: true } }, items: { orderBy: { id: "asc" }, select: { id: true, quantity: true, paidQty: true, receivedQty: true, supportedQty: true, exchangedFromProductId: true, sku: { select: { productId: true } } } } } });
  const limits = await tx.schoolProduct.findMany({ where: { schoolId: order.student.schoolId }, select: { productId: true, supportedQty: true } });
  const items = order.items.map((i) => ({ ...i, productId: i.exchangedFromProductId ?? i.sku.productId }));
  const otherOrders = await remainingSupport(tx, order.studentId, new Map(limits.map((l) => [l.productId, l.supportedQty])), orderId);
  const left = subtractUsed(otherOrders, items.filter(lineLocked));
  for (const i of splitSupported(items.filter((i) => !lineLocked(i)), left)) await tx.orderItem.update({ where: { id: i.id }, data: { supportedQty: i.supportedQty } });
}

// 품목을 더하거나 빼면 주문 상태를 맞춘다: 수령 가능인데 준비 안 된 줄이 생기면 준비 중으로,
// 준비 중인데 남은 줄이 모두 준비됐으면 수령 가능으로, 일부 수령인데 남은 줄이 없으면 수령 완료로.
export async function syncOrderProgress(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, items: { select: { quantity: true, preparedQty: true, receivedQty: true } } } });
  const allPrepared = order.items.every((i) => i.preparedQty >= i.quantity);
  const allReceived = order.items.every((i) => i.receivedQty >= i.quantity);
  const next: OrderStatus | null =
    order.status === "READY" && !allPrepared ? "PREPARING"
    : order.status === "PREPARING" && allPrepared ? "READY"
    : order.status === "PARTIALLY_RECEIVED" && allReceived ? "RECEIVED"
    : null;
  if (next) await tx.order.update({ where: { id: orderId }, data: { status: next, ...(next === "READY" && { readyAt: new Date() }), ...(next === "RECEIVED" && { receivedAt: new Date() }) } });
}

// 학생이 이미 받은(주문한) 지원 수량을 빼고 남은 지원 수량. 취소한 주문은 세지 않는다.
// 교체 수령(치마 → 바지)은 원래 품목(치마)의 지원을 쓴 것으로 센다. excludeOrderId: 다시 나누는 중인 주문은 빼고 센다.
export async function remainingSupport(db: Prisma.TransactionClient, studentId: string, supportByProduct: Map<string, number>, excludeOrderId?: string) {
  const used = await db.orderItem.findMany({
    where: { supportedQty: { gt: 0 }, order: { studentId, status: { not: "CANCELLED" }, ...(excludeOrderId && { id: { not: excludeOrderId } }) } },
    select: { supportedQty: true, exchangedFromProductId: true, sku: { select: { productId: true } } },
  });
  return subtractUsed(supportByProduct, used.map((u) => ({ productId: u.exchangedFromProductId ?? u.sku.productId, supportedQty: u.supportedQty })));
}

export function subtractUsed(supportByProduct: Map<string, number>, used: { productId: string; supportedQty: number }[]) {
  const left = new Map(supportByProduct);
  for (const u of used) left.set(u.productId, Math.max(0, (left.get(u.productId) ?? 0) - u.supportedQty));
  return left;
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
