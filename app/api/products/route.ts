import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { productSchema } from "@/lib/schemas";

export const POST = adminHandler({ P2003: "패턴을 찾을 수 없습니다." }, async (request, _, userId) => {
  const product = await prisma.product.create({ data: productSchema.parse(await readJson(request)) });
  await audit(userId, "PRODUCT_CREATED", "Product", product.id);
  return { id: product.id };
});
