import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { skuSchema } from "@/lib/schemas";

// 사이즈(SKU)를 만든다. "85, 90 95"처럼 여러 사이즈를 한 번에 받을 수 있다.
// SKU 코드는 품목 ID 끝자리 + 사이즈로 자동으로 만든다.
export const POST = adminHandler<{ id: string }>({ P2002: "이미 등록된 사이즈가 있습니다.", P2003: "품목을 찾을 수 없습니다." }, async (request, { id: productId }, userId) => {
  const body = await readJson(request);
  const sizes = [...new Set(String(body?.size ?? "").split(/[\s,]+/).filter(Boolean))];
  const items = (sizes.length ? sizes : [""]).map((size) => skuSchema.parse({ ...body, size }));
  const skus = await prisma.$transaction(items.map(({ size }) =>
    prisma.sku.create({ data: { productId, size, code: `${productId.slice(-8)}-${size}` } }),
  ));
  for (const sku of skus) await audit(userId, "SKU_CREATED", "Sku", sku.id);
  return { id: skus[0].id };
});
