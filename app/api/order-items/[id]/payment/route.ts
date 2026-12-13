import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { altered } from "@/lib/orders";
import { paymentSchema } from "@/lib/schemas";

// 품목 하나의 현장 결제 개수를 바꾼다. 결제할 개수 = 수량 - 나라 지원분.
// 받아간 품목은 바꿀 수 없다 — 수령은 결제가 끝나야 되므로, 그 뒤에 기록을 줄이면 돈 안 받고 내준 것처럼 된다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { paidQty } = paymentSchema.parse(await readJson(request));
  const item = await prisma.orderItem.findUnique({ where: { id }, select: { quantity: true, supportedQty: true, receivedQty: true, paidQty: true, alteration: true, order: { select: { status: true } } } });
  if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
  if (item.order.status === "CANCELLED") throw new ApiError(409, "취소된 주문입니다.");
  if (item.receivedQty > 0) throw new ApiError(409, "이미 받아간 품목은 결제를 바꿀 수 없습니다.");
  if (paidQty < item.paidQty && altered(item)) throw new ApiError(409, "수선이 들어간 품목은 환불할 수 없습니다.");
  const payable = item.quantity - item.supportedQty;
  if (paidQty > payable) throw new ApiError(400, `결제할 개수는 ${payable}개까지입니다.`);
  await prisma.orderItem.update({ where: { id }, data: { paidQty } });
  await audit(userId, "ITEM_PAID", "OrderItem", id, { paidQty });
});
