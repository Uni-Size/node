import { adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

// 주문 이력이 있으면 FK(RESTRICT)에 걸려 P2003으로 거절된다.
export const DELETE = adminHandler<{ id: string }>({ P2025: "사이즈를 찾을 수 없습니다.", P2003: "주문 이력이 있어 삭제할 수 없습니다." }, async (_, { id }, userId) => {
  await prisma.sku.delete({ where: { id } });
  await audit(userId, "SKU_DELETED", "Sku", id);
});
