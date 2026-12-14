import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ApiError, customerHandler, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { paymentSummary } from "@/lib/orders";
import { RESERVED_STATUSES } from "@/lib/presentation";

const schema = z.object({
  amount: z.number().int().positive(),
  paid: z.number().int(),
});

export const POST = customerHandler<{ id: string }>({}, async (request, { id }, userId) => {
  const expected = schema.parse(await readJson(request));
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id, student: { userId } },
      include: { items: true, payments: true },
    });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
    if (!RESERVED_STATUSES.includes(order.status as (typeof RESERVED_STATUSES)[number])) {
      throw new ApiError(409, "현재 주문 상태에서는 결제 완료를 확인할 수 없습니다.");
    }

    const { state, balance, paid } = paymentSummary(order);
    if (state !== "AWAITING" || balance !== expected.amount || paid !== expected.paid) {
      throw new ApiError(409, "결제 상태 또는 금액이 바뀌었습니다. 현재 주문서를 확인해주세요.");
    }

    await tx.payment.create({ data: { orderId: id, amount: balance, method: "현장", userId } });
    await tx.auditLog.create({
      data: { userId, action: "ORDER_PAID", entityType: "Order", entityId: id, metadata: { amount: balance } },
    });
    return { amount: balance };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
});
