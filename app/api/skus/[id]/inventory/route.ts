import { Prisma } from "@prisma/client";
import { ApiError, adminHandler, readJson } from "@/lib/admin-api";
import { allocateBackorders } from "@/lib/orders";
import { prisma } from "@/lib/prisma";
import { inventorySchema } from "@/lib/schemas";

const changed = "그 사이 재고가 바뀌었습니다. 새로고침 후 다시 입력해주세요.";

// 보유 수량 직접 수정(실사·입고 반영). 낙관적 잠금: 화면이 읽은 version과 같을 때만 바꾼다.
// 주문 승인·배정도 version을 올리므로, 그 사이 예약이 생겼으면 덮어쓰지 않고 409로 새로고침을 요구한다.
// 보유는 예약보다 적게 할 수 없다(가용 ≥ 0, DB CHECK 제약도 있음). 늘리면 발주 대기 주문에 자동 배정한다.
export const PATCH = adminHandler<{ id: string }>({ P2002: changed, P2003: "사이즈를 찾을 수 없습니다." }, async (request, { id: skuId }, userId) => {
  const { onHand, version } = inventorySchema.parse(await readJson(request));
  return prisma.$transaction(async (tx) => {
    const before = await tx.inventory.findUnique({ where: { skuId }, select: { onHand: true, reserved: true, version: true } });
    if (before) {
      if (before.version !== version) throw new ApiError(409, changed);
      if (onHand < before.reserved) throw new ApiError(400, `이미 예약된 ${before.reserved}개보다 적게 할 수 없습니다.`);
      const { count } = await tx.inventory.updateMany({ where: { skuId, version }, data: { onHand, version: { increment: 1 } } });
      if (count === 0) throw new ApiError(409, changed);
    } else {
      // 재고 행이 없는 옛 SKU: 처음 입력할 때 만든다(동시에 만들면 unique 충돌 → P2002 → 409).
      await tx.inventory.create({ data: { skuId, onHand } });
    }
    const { allocatedOrders } = await allocateBackorders(tx, [skuId], userId);
    await tx.auditLog.create({ data: { userId, action: "INVENTORY_ADJUSTED", entityType: "Sku", entityId: skuId, metadata: { from: before?.onHand ?? 0, to: onHand } } });
    return { allocatedOrders: allocatedOrders.length };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
});
