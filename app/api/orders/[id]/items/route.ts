import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { addItem } from "@/lib/orders";
import { orderItemAddSchema } from "@/lib/schemas";

// 스태프가 주문에 품목을 더한다(수령 완료·취소 전). 규칙은 addItem 참고. 필수 수선은 수선 대기로 넣고 작업 칸에서 적는다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (request, { id: orderId }, userId) => {
  const { skuId, quantity } = orderItemAddSchema.parse(await readJson(request));
  const itemId = await prisma.$transaction((tx) => addItem(tx, orderId, skuId, quantity, null));
  await audit(userId, "ORDER_ITEM_ADDED", "OrderItem", itemId, { orderId, skuId, quantity });
  return { id: itemId };
});
