import { ApiError, audit, customerHandler, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { assertCustomerCanEdit, changeItem } from "@/lib/orders";
import { customerExchangeSchema } from "@/lib/schemas";

// 학부모 사이즈 교환: 측정 기간에 받아가기 전 품목을 같은 품목의 다른 사이즈로(수량 그대로, 결제한 줄도 가능).
// 수량 줄이기·빼기는 매장 스태프가 한다.
export const POST = customerHandler<{ id: string }>({ P2002: "그 사이즈는 이미 주문에 있습니다. 매장에 문의해주세요.", P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id: orderId }, userId) => {
  const { itemId, skuId } = customerExchangeSchema.parse(await readJson(request));
  const before = await prisma.$transaction(async (tx) => {
    await assertCustomerCanEdit(tx, orderId, userId);
    const item = await tx.orderItem.findUnique({ where: { id: itemId }, select: { orderId: true, quantity: true } });
    if (!item || item.orderId !== orderId) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    return changeItem(tx, itemId, skuId, item.quantity);
  }, { isolationLevel: "Serializable" });
  await audit(userId, "CUSTOMER_ITEM_EXCHANGED", "OrderItem", itemId, { orderId, from: before.skuId, to: skuId });
});
