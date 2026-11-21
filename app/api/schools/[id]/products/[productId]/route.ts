import { adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

// 연결만 끊는다. 품목·재고·기존 주문은 그대로 남는다.
export const DELETE = adminHandler<{ id: string; productId: string }>({ P2025: "이 학교에 연결된 품목이 아닙니다." }, async (_, { id: schoolId, productId }, userId) => {
  await prisma.schoolProduct.delete({ where: { schoolId_productId: { schoolId, productId } } });
  await audit(userId, "SCHOOL_PRODUCT_REMOVED", "School", schoolId);
});
