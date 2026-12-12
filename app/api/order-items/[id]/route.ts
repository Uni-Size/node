import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { resplitSupport } from "@/lib/orders";
import { orderItemEditSchema } from "@/lib/schemas";

// 승인 대기 주문의 품목을 스태프가 고친다(입어 보고 사이즈·수량 변경). 승인 후에는 재고 예약이 걸려 있어 막는다.
// 같은 품목의 다른 사이즈로만 바꾼다. 수량 0이면 그 줄을 지운다(마지막 줄이면 주문 취소로 안내).
export const POST = adminHandler<{ id: string }>({ P2002: "같은 사이즈·수령 방법의 줄이 이미 있습니다. 그 줄의 수량을 바꿔주세요.", P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { skuId, quantity } = orderItemEditSchema.parse(await readJson(request));
  const before = await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id }, select: { orderId: true, skuId: true, quantity: true, sku: { select: { productId: true } }, order: { select: { status: true, _count: { select: { items: true } } } } } });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    if (item.order.status !== "PENDING_APPROVAL") throw new ApiError(409, "승인 대기 주문만 고칠 수 있습니다.");
    if (quantity === 0) {
      if (item.order._count.items === 1) throw new ApiError(400, "마지막 품목은 지울 수 없습니다. 주문을 취소해주세요.");
      await tx.orderItem.delete({ where: { id } });
    } else {
      const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { productId: true } });
      if (sku?.productId !== item.sku.productId) throw new ApiError(400, "같은 품목의 사이즈로만 바꿀 수 있습니다.");
      await tx.orderItem.update({ where: { id }, data: { skuId, quantity } });
    }
    await resplitSupport(tx, item.orderId);
    return item;
  });
  await audit(userId, "ORDER_ITEM_EDITED", "OrderItem", id, { orderId: before.orderId, from: { skuId: before.skuId, quantity: before.quantity }, to: { skuId, quantity } });
});
