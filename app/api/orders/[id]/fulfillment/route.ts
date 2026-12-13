import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { EDITABLE_STATUSES, setFulfillment } from "@/lib/orders";
import { fulfillmentSchema } from "@/lib/schemas";

// 어드민 일괄 수령 방법 변경: 아직 받아가지 않은 품목을 모두 매장 수령 또는 택배로.
export const POST = adminHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다.", P2002: "같은 사이즈가 매장 수령·택배로 나뉘어 있어 한꺼번에 바꿀 수 없습니다. 품목별로 바꿔주세요." }, async (request, { id }, userId) => {
  const { fulfillment } = fulfillmentSchema.parse(await readJson(request));
  const itemIds = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id }, select: { status: true, items: { where: { receivedQty: 0, fulfillment: { not: fulfillment } }, select: { id: true } } } });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
    if (!EDITABLE_STATUSES.includes(order.status)) throw new ApiError(409, "수령 완료·취소된 주문은 수령 방법을 바꿀 수 없습니다.");
    const ids = order.items.map((i) => i.id);
    await setFulfillment(tx, id, ids, fulfillment);
    return ids;
  });
  await audit(userId, fulfillment === "DELIVERY" ? "ORDER_ALL_DELIVERY" : "ORDER_ALL_PICKUP", "Order", id, { itemIds });
});
