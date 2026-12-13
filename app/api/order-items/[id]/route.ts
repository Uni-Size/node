import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { changeItem } from "@/lib/orders";
import { orderItemEditSchema } from "@/lib/schemas";

// 스태프가 주문 품목 한 줄을 고친다(사이즈·수량, 수량 0이면 삭제). 규칙은 changeItem 참고.
export const POST = adminHandler<{ id: string }>({ P2002: "같은 사이즈·수령 방법의 줄이 이미 있습니다. 그 줄의 수량을 바꿔주세요.", P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { skuId, quantity } = orderItemEditSchema.parse(await readJson(request));
  const before = await prisma.$transaction((tx) => changeItem(tx, id, skuId, quantity));
  await audit(userId, quantity === 0 ? "ORDER_ITEM_REMOVED" : "ORDER_ITEM_EDITED", "OrderItem", id, { orderId: before.orderId, from: { skuId: before.skuId, quantity: before.quantity }, to: { skuId, quantity } });
});
