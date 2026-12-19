import { ApiError, adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { statusAfterUnreceive } from "@/lib/orders";

// 실수로 누른 수령(출고) 되돌리기: 품목을 받기 전으로 돌리고 주문 상태를 다시 맞춘다.
// 수령 기록(Receipt)과 수령 감사 로그는 이력으로 남기고, 되돌린 사실은 ITEM_UNRECEIVED 감사 로그로 남긴다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (_request, { id }, userId) => {
  await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id }, select: { orderId: true, receivedQty: true, order: { select: { status: true } } } });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    if (item.receivedQty === 0 || (item.order.status !== "RECEIVED" && item.order.status !== "PARTIALLY_RECEIVED")) throw new ApiError(409, "수령하지 않은 품목입니다. 새로고침 후 다시 확인해주세요.");
    // 조건부 변경: 두 번 눌러도 한 번만 되돌린다
    const { count } = await tx.orderItem.updateMany({ where: { id, receivedQty: item.receivedQty }, data: { receivedQty: 0 } });
    if (!count) throw new ApiError(409, "다른 처리와 겹쳤습니다. 새로고침 후 다시 시도해주세요.");
    const items = await tx.orderItem.findMany({ where: { orderId: item.orderId }, select: { quantity: true, receivedQty: true, stock: true, alteration: true, nameTag: true } });
    await tx.order.update({ where: { id: item.orderId }, data: { status: statusAfterUnreceive(items), receivedAt: null } });
  });
  await audit(userId, "ITEM_UNRECEIVED", "OrderItem", id);
});
