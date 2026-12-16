import { Prisma } from "@prisma/client";
import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { paymentSummary } from "@/lib/orders";
import { RESERVED_STATUSES } from "@/lib/presentation";
import { staffPaymentSchema } from "@/lib/schemas";

// 결제 완료 기록(어드민): 카운터에서 받은 남은 금액을 결제 장부에 남긴다(학부모 확인 /pay 와 같은 장부).
// 화면에서 본 금액(amount)이 그사이 바뀌었으면(품목 수정·학부모 확인) 거절한다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { method, amount } = staffPaymentSchema.parse(await readJson(request));
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id }, include: { items: true, payments: true } });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
    if (!(RESERVED_STATUSES as readonly string[]).includes(order.status)) throw new ApiError(409, "승인 후 수령 전 주문만 결제를 기록할 수 있습니다.");
    const { state, balance } = paymentSummary(order);
    if (state !== "AWAITING" || balance !== amount) throw new ApiError(409, "결제 금액이 바뀌었습니다. 새로고침 후 다시 확인해주세요.");
    await tx.payment.create({ data: { orderId: id, amount, method, userId } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await audit(userId, "ORDER_PAID", "Order", id, { amount, method, staff: true });
  return { amount };
});
