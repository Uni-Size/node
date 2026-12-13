import { ApiError, adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { paymentSummary } from "@/lib/orders";
import { RESERVED_STATUSES } from "@/lib/presentation";

// 결제 카운터: 결제 대기 주문의 남은 금액을 결제 장부에 한 줄로 기록한다(부분 결제 없음).
// 결제 후 품목을 더해 다시 결제 대기가 되면 차액만 또 기록한다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (_request, { id }, userId) => {
  const amount = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id }, include: { items: true, payments: true } });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
    if (!(RESERVED_STATUSES as readonly string[]).includes(order.status)) throw new ApiError(409, "승인 후 수령 전 주문만 결제할 수 있습니다.");
    const { state, balance } = paymentSummary(order);
    if (state === "BEFORE") throw new ApiError(409, "재고 확인이 끝나지 않은 품목이 있습니다. 모든 품목을 확인한 뒤 결제해주세요.");
    if (state !== "AWAITING") throw new ApiError(409, "받을 금액이 없습니다.");
    await tx.payment.create({ data: { orderId: id, amount: balance, method: "현장", userId } });
    return balance;
  });
  await audit(userId, "ORDER_PAID", "Order", id, { amount });
  return { amount };
});
