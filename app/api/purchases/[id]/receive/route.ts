import { Prisma } from "@prisma/client";
import { ApiError, adminHandler, readJson } from "@/lib/admin-api";
import { allocateBackorders } from "@/lib/orders";
import { prisma } from "@/lib/prisma";
import { quantityFields } from "@/lib/schemas";

// 입고: 보유 재고를 늘리고, 같은 트랜잭션에서 발주 대기 주문에 자동 배정한다.
// 모든 줄이 다 들어오면 발주를 RECEIVED로 닫는다(일부 입고면 ORDERED 유지).
export const POST = adminHandler<{ id: string }>({}, async (request, { id }, userId) => {
  const lines = quantityFields(await readJson(request));
  return prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findUnique({ where: { id }, include: { items: true } });
    if (!po) throw new ApiError(404, "발주를 찾을 수 없습니다.");
    if (po.status !== "ORDERED") throw new ApiError(409, "입고가 끝난 발주입니다.");
    for (const line of lines) {
      const item = po.items.find((i) => i.id === line.id);
      if (!item) throw new ApiError(400, "이 발주에 없는 품목입니다.");
      if (line.quantity > item.quantity - item.receivedQuantity) throw new ApiError(400, "남은 수량보다 많이 입고할 수 없습니다.");
      await tx.purchaseOrderItem.update({ where: { id: item.id }, data: { receivedQuantity: { increment: line.quantity } } });
      await tx.inventory.upsert({
        where: { skuId: item.skuId },
        create: { skuId: item.skuId, onHand: line.quantity },
        update: { onHand: { increment: line.quantity }, version: { increment: 1 } },
      });
    }
    const skuIds = [...new Set(lines.map((l) => po.items.find((i) => i.id === l.id)!.skuId))];
    const { allocatedItems, allocatedOrders } = await allocateBackorders(tx, skuIds, userId);
    const open = await tx.purchaseOrderItem.count({ where: { purchaseOrderId: id, receivedQuantity: { lt: tx.purchaseOrderItem.fields.quantity } } });
    if (open === 0) await tx.purchaseOrder.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date() } });
    await tx.auditLog.create({ data: { userId, action: "PURCHASE_RECEIVED", entityType: "PurchaseOrder", entityId: id, metadata: { lines: lines.map((l) => ({ itemId: l.id, quantity: l.quantity })), allocatedItems, allocatedOrders: allocatedOrders.length } } });
    return { allocatedItems, allocatedOrders: allocatedOrders.length, closed: open === 0 };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
});
