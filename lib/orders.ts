import { Prisma, OrderStatus } from "@prisma/client";
import { prisma } from "./prisma";

// 승인 후 수령 완료 전: 품목 단위로 작업·준비·수령할 수 있는 주문 상태.
// APPROVED·PARTIALLY_RECEIVED는 발주 대기(예약) 품목이 남아 있을 수 있다 — 재고가 있는 품목은 먼저 준비해 당일 넘겨준다.
export const OPEN_STATUSES: OrderStatus[] = ["APPROVED", "ALLOCATED", "PREPARING", "PARTIALLY_RECEIVED"];
export const BACKORDER_STATUSES: OrderStatus[] = ["APPROVED", "PARTIALLY_RECEIVED"];
// 지금 넘겨줄 수 있는 품목: 재고 배정 + 준비 완료 + 아직 안 받음
export const readyToHand = (i: { allocation: string; preparedQty: number; receivedQty: number; quantity: number }) =>
  i.allocation === "ALLOCATED" && i.preparedQty >= i.quantity && i.receivedQty < i.quantity;

export async function approveOrder(orderId: string, actorId?: string) {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw new Error("주문을 찾을 수 없습니다.");
    if (order.status !== OrderStatus.PENDING_APPROVAL) throw new Error("승인 대기 주문만 승인할 수 있습니다.");

    let fullyAllocated = true;
    for (const item of order.items) {
      const updated = await tx.$executeRaw`
        UPDATE "Inventory"
        SET "reserved" = "reserved" + ${item.quantity}, "version" = "version" + 1, "updatedAt" = NOW()
        WHERE "skuId" = ${item.skuId} AND ("onHand" - "reserved") >= ${item.quantity}
      `;
      if (updated === 1) {
        await tx.orderItem.update({ where: { id: item.id }, data: { allocation: "ALLOCATED" } });
      } else {
        fullyAllocated = false;
        await tx.orderItem.update({ where: { id: item.id }, data: { allocation: "BACKORDERED" } });
      }
    }

    const result = await tx.order.update({
      where: { id: orderId },
      data: { status: fullyAllocated ? "ALLOCATED" : "APPROVED", approvedAt: new Date() },
    });
    await tx.auditLog.create({ data: { userId: actorId, action: "ORDER_APPROVED", entityType: "Order", entityId: orderId } });
    return result;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

// 발주 대기(BACKORDERED) 품목에 재고를 배정한다. 입고·재고 수정 직후 같은 트랜잭션 안에서 부른다.
// 먼저 들어온 주문부터 보되, 앞 품목이 수량이 모자라 배정이 안 되면 건너뛰고 뒤 품목 중 맞는 것을 배정한다(그리디).
// 한 주문의 품목이 모두 배정되면 주문을 '재고 배정'(ALLOCATED)으로 바꾼다.
export async function allocateBackorders(tx: Prisma.TransactionClient, skuIds: string[], actorId?: string) {
  const waiting = await tx.orderItem.findMany({
    where: { skuId: { in: skuIds }, allocation: "BACKORDERED", order: { status: { in: BACKORDER_STATUSES } } },
    orderBy: [{ order: { createdAt: "asc" } }, { id: "asc" }],
    select: { id: true, orderId: true, skuId: true, quantity: true },
  });
  const touched = new Set<string>();
  let allocatedItems = 0;
  for (const item of waiting) {
    // approveOrder와 같은 조건부 증가: 가용이 충분할 때만 예약(가용이 음수가 되지 않음)
    const updated = await tx.$executeRaw`
      UPDATE "Inventory"
      SET "reserved" = "reserved" + ${item.quantity}, "version" = "version" + 1, "updatedAt" = NOW()
      WHERE "skuId" = ${item.skuId} AND ("onHand" - "reserved") >= ${item.quantity}
    `;
    if (updated !== 1) continue;
    await tx.orderItem.update({ where: { id: item.id }, data: { allocation: "ALLOCATED" } });
    touched.add(item.orderId);
    allocatedItems++;
  }
  const allocatedOrders: string[] = [];
  for (const orderId of touched) {
    if (await tx.orderItem.count({ where: { orderId, allocation: { not: "ALLOCATED" } } }) > 0) continue;
    // 일부 수령(PARTIALLY_RECEIVED) 주문은 상태를 그대로 둔다 — 남은 품목을 준비하면 수령 가능이 된다
    const { count } = await tx.order.updateMany({ where: { id: orderId, status: "APPROVED" }, data: { status: "ALLOCATED" } });
    if (count === 0) continue;
    await tx.auditLog.create({ data: { userId: actorId, action: "ORDER_ALLOCATED", entityType: "Order", entityId: orderId } });
    allocatedOrders.push(orderId);
  }
  return { allocatedItems, allocatedOrders };
}

export function suggestedPurchaseQuantity(demand: number, available: number, inbound: number) {
  return Math.max(0, demand - available - inbound);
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
