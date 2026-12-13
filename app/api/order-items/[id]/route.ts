import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { EDITABLE_STATUSES, lineLocked, resplitSupport, syncOrderProgress } from "@/lib/orders";
import { orderItemEditSchema } from "@/lib/schemas";

// 스태프가 주문 품목 한 줄을 고친다(사이즈·수량 변경, 수량 0이면 삭제). 수령 완료·취소 전 주문에서,
// 결제를 시작하지 않았고 아직 받아가지 않은 줄만. 같은 품목의 다른 사이즈로만 바꾼다.
// 바꾸면 그 줄은 다시 준비해야 하고(준비 완료 해제), 지원 수량을 다시 나눈 뒤 주문 상태를 맞춘다.
export const POST = adminHandler<{ id: string }>({ P2002: "같은 사이즈·수령 방법의 줄이 이미 있습니다. 그 줄의 수량을 바꿔주세요.", P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { skuId, quantity } = orderItemEditSchema.parse(await readJson(request));
  const before = await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id }, select: { orderId: true, skuId: true, quantity: true, paidQty: true, receivedQty: true, sku: { select: { productId: true } }, order: { select: { status: true, _count: { select: { items: true } } } } } });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    if (!EDITABLE_STATUSES.includes(item.order.status)) throw new ApiError(409, "수령 완료·취소된 주문은 고칠 수 없습니다.");
    if (lineLocked(item)) throw new ApiError(409, "결제를 시작했거나 받아간 품목은 고칠 수 없습니다. 결제를 되돌린 뒤 고쳐주세요.");
    if (quantity === 0) {
      if (item.order._count.items === 1) throw new ApiError(400, "마지막 품목은 지울 수 없습니다. 주문을 취소해주세요.");
      await tx.orderItem.delete({ where: { id } });
    } else {
      const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { productId: true } });
      if (sku?.productId !== item.sku.productId) throw new ApiError(400, "같은 품목의 사이즈로만 바꿀 수 있습니다.");
      await tx.orderItem.update({ where: { id }, data: { skuId, quantity, preparedQty: 0 } });
    }
    await resplitSupport(tx, item.orderId);
    await syncOrderProgress(tx, item.orderId);
    return item;
  });
  await audit(userId, quantity === 0 ? "ORDER_ITEM_REMOVED" : "ORDER_ITEM_EDITED", "OrderItem", id, { orderId: before.orderId, from: { skuId: before.skuId, quantity: before.quantity }, to: { skuId, quantity } });
});
