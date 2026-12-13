import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { EDITABLE_STATUSES, lineLocked, resplitSupport, syncOrderProgress, visibleTo } from "@/lib/orders";
import { orderItemAddSchema } from "@/lib/schemas";

// 스태프가 주문에 품목을 더한다(수령 완료·취소 전). 학교 판매 품목 중 학생 성별에 맞는 것만, 매장 수령으로.
// 같은 사이즈 줄이 결제 전이면 그 줄 수량을 늘리고(다시 준비), 이미 결제·수령한 줄이면 거절한다(줄이 하나뿐이어야 해서).
// 필수 수선이 있는 패턴이면 수선 대기로 넣는다(내용은 작업 칸에서 적는다).
export const POST = adminHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (request, { id: orderId }, userId) => {
  const { skuId, quantity } = orderItemAddSchema.parse(await readJson(request));
  const itemId = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true, student: { select: { schoolId: true, gender: true } } } });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
    if (!EDITABLE_STATUSES.includes(order.status)) throw new ApiError(409, "수령 완료·취소된 주문에는 품목을 더할 수 없습니다.");
    const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { productId: true, product: { select: { pattern: { select: { alterations: { where: { required: true }, select: { alterationTypeId: true } } } } } } } });
    const sp = sku && await tx.schoolProduct.findUnique({ where: { schoolId_productId: { schoolId: order.student.schoolId, productId: sku.productId } }, select: { price: true, gender: true } });
    if (!sku || !sp || !visibleTo(sp.gender, order.student.gender)) throw new ApiError(400, "이 학생에게 판매할 수 없는 품목입니다.");

    const same = await tx.orderItem.findUnique({ where: { orderId_skuId_fulfillment: { orderId, skuId, fulfillment: "PICKUP" } }, select: { id: true, quantity: true, paidQty: true, receivedQty: true } });
    let id: string;
    if (same) {
      if (lineLocked(same)) throw new ApiError(409, "같은 사이즈 품목을 이미 결제했거나 받아갔습니다. 다른 사이즈로 더하거나 새 주문으로 받아주세요.");
      if (same.quantity + quantity > 20) throw new ApiError(400, "한 줄 수량은 20개까지입니다.");
      await tx.orderItem.update({ where: { id: same.id }, data: { quantity: same.quantity + quantity, preparedQty: 0 } });
      id = same.id;
    } else {
      const required = sku.product.pattern.alterations.length > 0;
      id = (await tx.orderItem.create({ data: { orderId, skuId, quantity, unitPrice: sp.price, ...(required && { alteration: "PENDING" as const }) } })).id;
    }
    await resplitSupport(tx, orderId);
    await syncOrderProgress(tx, orderId);
    return id;
  });
  await audit(userId, "ORDER_ITEM_ADDED", "OrderItem", itemId, { orderId, skuId, quantity });
  return { id: itemId };
});
