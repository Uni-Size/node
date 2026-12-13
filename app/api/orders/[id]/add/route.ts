import { audit, customerHandler, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { addItem, assertCustomerCanEdit } from "@/lib/orders";
import { customerAddSchema } from "@/lib/schemas";

// 학부모 추가 구입: 측정 기간에 진행 중 주문에 품목을 더한다(남은 나라 지원이 있으면 먼저 적용, 나머지는 현장 결제).
export const POST = customerHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (request, { id: orderId }, userId) => {
  const { skuId, quantity, alterations } = customerAddSchema.parse(await readJson(request));
  const itemId = await prisma.$transaction(async (tx) => {
    await assertCustomerCanEdit(tx, orderId, userId);
    return addItem(tx, orderId, skuId, quantity, alterations);
  }, { isolationLevel: "Serializable" });
  await audit(userId, "CUSTOMER_ITEM_ADDED", "OrderItem", itemId, { orderId, skuId, quantity });
  return { id: itemId };
});
