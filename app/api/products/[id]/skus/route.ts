import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { skuSchema } from "@/lib/schemas";

// 사이즈(SKU)와 초기 재고를 함께 만든다. 코드를 비우면 품목 ID 끝자리 + 사이즈로 만든다.
export const POST = adminHandler<{ id: string }>({ P2002: "이미 등록된 SKU 코드입니다.", P2003: "품목을 찾을 수 없습니다." }, async (request, { id: productId }, userId) => {
  const { size, code, onHand } = skuSchema.parse(await readJson(request));
  const sku = await prisma.sku.create({
    data: { productId, size, code: code || `${productId.slice(-8)}-${size}`, inventory: { create: { onHand } } },
  });
  await audit(userId, "SKU_CREATED", "Sku", sku.id);
  return { id: sku.id };
});
