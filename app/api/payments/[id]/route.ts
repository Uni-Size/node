import { ApiError, adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

// 잘못 누른 결제·환불 기록 되돌리기: 그 주문의 마지막 기록만, 수령 완료 전에만 지운다(감사 로그에 금액을 남긴다).
export const DELETE = adminHandler<{ id: string }>({ P2025: "결제 기록을 찾을 수 없습니다." }, async (_request, { id }, userId) => {
  const removed = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id }, include: { order: { select: { status: true } } } });
    if (!payment) throw new ApiError(404, "결제 기록을 찾을 수 없습니다.");
    if (payment.order.status === "RECEIVED") throw new ApiError(409, "수령 완료된 주문의 결제 기록은 되돌릴 수 없습니다.");
    const last = await tx.payment.findFirst({ where: { orderId: payment.orderId }, orderBy: { paidAt: "desc" }, select: { id: true } });
    if (last?.id !== id) throw new ApiError(409, "마지막 결제 기록만 되돌릴 수 있습니다.");
    await tx.payment.delete({ where: { id } });
    return payment;
  });
  await audit(userId, "PAYMENT_REVERTED", "Order", removed.orderId, { amount: removed.amount, method: removed.method, note: removed.note });
});
