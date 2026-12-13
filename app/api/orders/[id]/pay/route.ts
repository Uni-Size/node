import { ApiError, adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { owesPayment, paymentState } from "@/lib/orders";
import { RESERVED_STATUSES } from "@/lib/presentation";

// 결제 카운터: 결제 대기 주문의 남은 금액을 한 번에 결제 완료로 기록한다(품목마다 결제할 개수까지).
// 품목별 결제 칸(+1/−1)은 주문 상세에 그대로 있어 잘못 누른 것을 고칠 수 있다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (_request, { id }, userId) => {
  const amount = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id }, select: { status: true, items: true } });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
    if (!(RESERVED_STATUSES as readonly string[]).includes(order.status)) throw new ApiError(409, "승인 후 수령 전 주문만 결제할 수 있습니다.");
    const state = paymentState(order.items);
    if (state === "BEFORE") throw new ApiError(409, "재고 확인이 끝나지 않은 품목이 있습니다. 모든 품목을 확인한 뒤 결제해주세요.");
    if (state !== "AWAITING") throw new ApiError(409, "이미 결제가 끝난 주문입니다.");
    let amount = 0;
    for (const i of order.items.filter(owesPayment)) {
      const payable = i.quantity - i.supportedQty;
      amount += (payable - i.paidQty) * i.unitPrice;
      await tx.orderItem.update({ where: { id: i.id }, data: { paidQty: payable } });
    }
    return amount;
  });
  await audit(userId, "ORDER_PAID", "Order", id, { amount });
  return { amount };
});
