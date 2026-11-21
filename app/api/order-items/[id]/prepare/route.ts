import { Prisma } from "@prisma/client";
import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { prepareSchema } from "@/lib/schemas";

const busy = ["PENDING", "IN_PROGRESS"] as const;

// 품목 하나 준비 완료/취소. 재고 배정된 주문(ALLOCATED·PREPARING)만.
// - 첫 품목을 준비하면 주문이 '준비 중'(PREPARING)으로
// - 마지막 품목까지 준비되면 주문이 '수령 가능'(READY)으로 — 같은 트랜잭션
// - 수선·명찰 작업이 남은 품목은 준비 완료 불가(전체 준비 완료와 같은 규칙)
export const POST = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { prepared } = prepareSchema.parse(await readJson(request));
  const result = await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id }, include: { order: { select: { id: true, status: true } } } });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    const { order } = item;
    if (order.status !== "ALLOCATED" && order.status !== "PREPARING")
      throw new ApiError(409, order.status === "READY" ? "이미 수령 가능한 주문입니다." : "재고가 배정된 주문만 준비할 수 있습니다.");
    if (prepared && (busy.includes(item.alteration as never) || busy.includes(item.nameTag as never)))
      throw new ApiError(409, "수선 또는 명찰 작업을 먼저 완료해주세요.");

    await tx.orderItem.update({ where: { id }, data: { preparedQty: prepared ? item.quantity : 0 } });
    if (order.status === "ALLOCATED") await tx.order.update({ where: { id: order.id }, data: { status: "PREPARING" } });

    const left = await tx.orderItem.count({ where: { orderId: order.id, preparedQty: { lt: tx.orderItem.fields.quantity } } });
    if (left === 0) {
      await tx.order.update({ where: { id: order.id }, data: { status: "READY", readyAt: new Date() } });
      await tx.auditLog.create({ data: { userId, action: "ORDER_READY", entityType: "Order", entityId: order.id } });
    }
    return { orderId: order.id, ready: left === 0 };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await audit(userId, prepared ? "ITEM_PREPARED" : "ITEM_UNPREPARED", "OrderItem", id);
  return result;
});
