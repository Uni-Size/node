import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { alterationTypeSchema } from "@/lib/schemas";

export const POST = adminHandler({ P2002: "같은 이름의 수선 종류가 이미 있습니다." }, async (request, _, userId) => {
  const type = await prisma.alterationType.create({ data: alterationTypeSchema.parse(await readJson(request)), select: { id: true } });
  await audit(userId, "ALTERATION_TYPE_CREATED", "AlterationType", type.id);
  return { id: type.id };
});
