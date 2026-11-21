import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { productSchema } from "@/lib/schemas";

type Params = { id: string };
const notFound = "품목을 찾을 수 없습니다.";

export const PATCH = adminHandler<Params>({ P2025: notFound, P2003: "패턴을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  await prisma.product.update({ where: { id }, data: productSchema.parse(await readJson(request)) });
  await audit(userId, "PRODUCT_UPDATED", "Product", id);
});

export const DELETE = adminHandler<Params>({ P2025: notFound, P2003: "사이즈나 학교 연결이 남아 있어 삭제할 수 없습니다. 먼저 정리해주세요." }, async (_, { id }, userId) => {
  await prisma.product.delete({ where: { id } });
  await audit(userId, "PRODUCT_DELETED", "Product", id);
});
