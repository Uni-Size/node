import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { EDITABLE_STATUSES } from "@/lib/orders";
import { SHIPPING_FEE } from "@/lib/presentation";
import { fulfillmentSchema } from "@/lib/schemas";

// 수령 방법은 어드민이 정한다: 품목을 택배로 바꾸고, 주문에 주소가 없으면 이때 받는다.
// 택배비는 택배 품목이 하나라도 있으면 주문당 한 번(없어지면 0). 주소는 매장 수령으로 되돌려도 남겨 둔다(다시 택배로 바꿀 때 재사용).
export const POST = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다.", P2002: "같은 사이즈가 이미 그 수령 방법으로 들어가 있습니다. 수량을 합쳐서 고쳐주세요." }, async (request, { id }, userId) => {
  const { fulfillment, deliveryAddress } = fulfillmentSchema.parse(await readJson(request));
  await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id }, select: { orderId: true, receivedQty: true, order: { select: { status: true, deliveryAddress: true } } } });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    if (!EDITABLE_STATUSES.includes(item.order.status)) throw new ApiError(409, "수령 완료·취소된 주문은 수령 방법을 바꿀 수 없습니다.");
    if (item.receivedQty > 0) throw new ApiError(409, "이미 받아간 품목입니다.");
    const address = deliveryAddress ?? item.order.deliveryAddress;
    if (fulfillment === "DELIVERY" && !address) throw new ApiError(400, "택배 받을 주소를 입력해주세요.");
    await tx.orderItem.update({ where: { id }, data: { fulfillment } });
    const delivery = await tx.orderItem.count({ where: { orderId: item.orderId, fulfillment: "DELIVERY" } });
    await tx.order.update({ where: { id: item.orderId }, data: { shippingFee: delivery > 0 ? SHIPPING_FEE : 0, ...(deliveryAddress && { deliveryAddress }) } });
  });
  await audit(userId, fulfillment === "DELIVERY" ? "ITEM_DELIVERY" : "ITEM_PICKUP", "OrderItem", id);
});
