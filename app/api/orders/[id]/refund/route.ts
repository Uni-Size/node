import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { paymentSummary } from "@/lib/orders";
import { refundSchema } from "@/lib/schemas";

// 환불 기록(어드민만): 품목을 줄이거나 빼서(또는 주문 취소로) 돌려줄 돈이 생기면 그 금액을 결제 장부에 −로 남긴다.
// 실제 돈을 돌려주는 것은 매장에서 하고, 여기에는 방법과 내용을 적는다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { method, note } = refundSchema.parse(await readJson(request));
  const amount = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id }, include: { items: true, payments: true } });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
    const { state, balance } = paymentSummary(order);
    if (state !== "REFUND") throw new ApiError(409, "돌려줄 금액이 없습니다.");
    await tx.payment.create({ data: { orderId: id, amount: balance, method, note, userId } });
    return -balance;
  });
  await audit(userId, "ORDER_REFUNDED", "Order", id, { amount, method, note });
  return { amount };
});
