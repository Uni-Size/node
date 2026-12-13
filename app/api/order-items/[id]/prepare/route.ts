import { Prisma } from "@prisma/client";
import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { OPEN_STATUSES } from "@/lib/orders";
import { prepareSchema } from "@/lib/schemas";

const busy = ["PENDING", "IN_PROGRESS"] as const;

// 품목 하나 준비 완료/취소. 다른 품목이 아직이어도 먼저 준비해 당일 넘겨줄 수 있다.
// - 첫 품목을 준비하면 주문이 '준비 중'(PREPARING)으로
// - 마지막 품목까지 준비되면 주문이 '수령 가능'(READY)으로 — 같은 트랜잭션
// - 수선·명찰 작업이 남은 품목은 준비 완료 불가(전체 준비 완료와 같은 규칙)
// - 예약(입고 대기) 품목은 준비 불가 — 입고되면 재고 있음으로 바꾼 뒤. 준비하면 재고 있음으로 본다(재고 확인 겸).
export const POST = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { prepared } = prepareSchema.parse(await readJson(request));
  const result = await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id }, include: { order: { select: { id: true, status: true } } } });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    const { order } = item;
    if (!OPEN_STATUSES.includes(order.status))
      throw new ApiError(409, order.status === "READY" ? "이미 수령 가능한 주문입니다." : "준비할 수 없는 주문 상태입니다.");
    if (item.receivedQty >= item.quantity) throw new ApiError(409, "이미 수령한 품목입니다.");
    if (prepared && (busy.includes(item.alteration as never) || busy.includes(item.nameTag as never)))
      throw new ApiError(409, "수선 또는 명찰 작업을 먼저 완료해주세요.");
    if (prepared && item.stock === "RESERVED") throw new ApiError(409, "예약(입고 대기) 품목입니다. 입고되면 ‘재고 있음’으로 바꾼 뒤 준비해주세요.");

    await tx.orderItem.update({ where: { id }, data: prepared ? { preparedQty: item.quantity, stock: "IN_STOCK" } : { preparedQty: 0 } });
    if (order.status === "APPROVED") await tx.order.update({ where: { id: order.id }, data: { status: "PREPARING" } });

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
