import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { syncOrderProgress } from "@/lib/orders";
import { RESERVED_STATUSES } from "@/lib/presentation";
import { stockSchema } from "@/lib/schemas";

// 스태프 재고 확인: 매장에 있으면 재고 있음, 없으면 예약(입고 대기 — 예약 현황에서 발주 수량으로 센다).
// 입고되면 다시 재고 있음으로. 예약으로 바꾸면 준비 완료가 풀린다. 모든 품목을 확인하면 주문이 결제 대기가 된다.
export const POST = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { stock } = stockSchema.parse(await readJson(request));
  await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id }, select: { orderId: true, receivedQty: true, order: { select: { status: true } } } });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    if (!(RESERVED_STATUSES as readonly string[]).includes(item.order.status)) throw new ApiError(409, "승인 후 수령 전 주문만 재고를 확인할 수 있습니다.");
    if (item.receivedQty > 0) throw new ApiError(409, "이미 받아간 품목입니다.");
    await tx.orderItem.update({ where: { id }, data: { stock, ...(stock === "RESERVED" && { preparedQty: 0 }) } });
    await syncOrderProgress(tx, item.orderId);
  });
  await audit(userId, stock === "RESERVED" ? "ITEM_RESERVED" : "ITEM_IN_STOCK", "OrderItem", id);
});
