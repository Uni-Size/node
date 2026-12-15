import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ApiError, customerHandler, readJson } from "@/lib/admin-api";
import { OPEN_STATUSES, paymentSummary, readyToHand, settled } from "@/lib/orders";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  items: z.array(z.object({ id: z.string().min(1), quantity: z.number().int().positive() })).min(1),
});

export const POST = customerHandler<{ id: string }>({}, async (request, { id }, userId) => {
  const { items } = schema.parse(await readJson(request));
  const expected = new Map(items.map((item) => [item.id, item.quantity]));
  if (expected.size !== items.length) throw new ApiError(400, "수령할 품목을 다시 확인해주세요.");

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id, student: { userId } },
      include: { items: true, payments: true, student: { select: { name: true } } },
    });
    if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");

    const selected = order.items.filter((item) => expected.has(item.id));
    if (selected.length !== expected.size || selected.some((item) =>
      item.fulfillment !== "PICKUP" || item.quantity !== expected.get(item.id)
    )) throw new ApiError(409, "수령할 품목이 바뀌었습니다. 현재 주문서를 확인해주세요.");

    const remaining = selected.filter((item) => item.receivedQty < item.quantity);
    if (!remaining.length) return { status: order.status };

    if ((!OPEN_STATUSES.includes(order.status) && order.status !== "READY") || !settled(paymentSummary(order).state)) {
      throw new ApiError(409, "현재 주문 상태에서는 수령을 확인할 수 없습니다.");
    }
    if (!remaining.every(readyToHand)) throw new ApiError(409, "품목의 준비 상태가 바뀌었습니다. 현재 주문서를 확인해주세요.");

    const ids = remaining.map((item) => item.id);
    const receivedIds = new Set(ids);
    const hasOutstanding = order.items.some((item) => !receivedIds.has(item.id) && item.receivedQty < item.quantity);
    const status = hasOutstanding ? "PARTIALLY_RECEIVED" : "RECEIVED";
    for (const item of remaining) {
      await tx.orderItem.update({ where: { id: item.id }, data: { receivedQty: item.quantity } });
    }
    await tx.order.update({ where: { id }, data: { status, receivedAt: hasOutstanding ? undefined : new Date() } });
    await tx.receipt.create({ data: { orderId: id, receiverName: `${order.student.name} 학생 주문 (고객 확인)` } });
    await tx.auditLog.create({
      data: { userId, action: `ORDER_${status}`, entityType: "Order", entityId: id, metadata: { itemIds: ids, customerConfirmed: true } },
    });
    return { status };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
});
