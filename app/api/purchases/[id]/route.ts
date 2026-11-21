import { ApiError, adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

// 잘못 만든 발주 취소. 하나라도 입고됐으면 재고에 이미 반영됐으므로 지우지 않는다.
export const DELETE = adminHandler<{ id: string }>({ P2025: "발주를 찾을 수 없습니다." }, async (_, { id }, userId) => {
  await prisma.$transaction(async (tx) => {
    if (await tx.purchaseOrderItem.count({ where: { purchaseOrderId: id, receivedQuantity: { gt: 0 } } }) > 0)
      throw new ApiError(409, "이미 입고된 수량이 있어 취소할 수 없습니다.");
    await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
    await tx.purchaseOrder.delete({ where: { id } });
  });
  await audit(userId, "PURCHASE_CANCELLED", "PurchaseOrder", id);
});
