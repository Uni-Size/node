import { adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

// 재고가 0인 Inventory 행만 같이 지운다. 재고가 남아 있거나 주문·발주 이력이 있으면
// FK(RESTRICT)에 걸려 P2003 → 트랜잭션 전체가 롤백된다.
export const DELETE = adminHandler<{ id: string }>({ P2025: "사이즈를 찾을 수 없습니다.", P2003: "재고가 남아 있거나 주문·발주 이력이 있어 삭제할 수 없습니다." }, async (_, { id }, userId) => {
  await prisma.$transaction([
    prisma.inventory.deleteMany({ where: { skuId: id, onHand: 0, reserved: 0 } }),
    prisma.sku.delete({ where: { id } }),
  ]);
  await audit(userId, "SKU_DELETED", "Sku", id);
});
