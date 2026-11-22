import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { skuSchema } from "@/lib/schemas";

// 사이즈(SKU)와 초기 재고를 함께 만든다. "85, 90 95"처럼 여러 사이즈를 한 번에 받으면 모두 같은 초기 재고로 만든다.
// 코드를 비우면 품목 ID 끝자리 + 사이즈로 만든다(직접 입력은 사이즈 하나일 때만).
export const POST = adminHandler<{ id: string }>({ P2002: "이미 등록된 사이즈 또는 SKU 코드가 있습니다.", P2003: "품목을 찾을 수 없습니다." }, async (request, { id: productId }, userId) => {
  const body = await readJson(request);
  const sizes = [...new Set(String(body?.size ?? "").split(/[\s,]+/).filter(Boolean))];
  const items = (sizes.length ? sizes : [""]).map((size) => skuSchema.parse({ ...body, size }));
  if (items.length > 1 && items[0].code) throw new ApiError(400, "SKU 코드는 사이즈를 하나만 추가할 때 입력할 수 있습니다.");
  const skus = await prisma.$transaction(items.map(({ size, code, onHand }) =>
    prisma.sku.create({ data: { productId, size, code: code || `${productId.slice(-8)}-${size}`, inventory: { create: { onHand } } } }),
  ));
  for (const sku of skus) await audit(userId, "SKU_CREATED", "Sku", sku.id);
  return { id: skus[0].id };
});
