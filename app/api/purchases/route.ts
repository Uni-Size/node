import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { quantityFields } from "@/lib/schemas";

// 발주서 만들기 = 공장에 주문 완료(ORDERED). 작성 중 단계는 두지 않는다.
export const POST = adminHandler({ P2003: "사이즈를 찾을 수 없습니다." }, async (request, _, userId) => {
  const lines = quantityFields(await readJson(request));
  const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const po = await prisma.purchaseOrder.create({
    data: {
      number: `PO-${today}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
      status: "ORDERED",
      orderedAt: new Date(),
      items: { create: lines.map((l) => ({ skuId: l.id, quantity: l.quantity })) },
    },
    select: { id: true },
  });
  await audit(userId, "PURCHASE_ORDERED", "PurchaseOrder", po.id, { lines: lines.length });
  return { id: po.id };
});
