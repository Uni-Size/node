import { adminHandler, audit, readForm } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { patternImage, patternSchema } from "@/lib/schemas";

export const POST = adminHandler({ P2002: "같은 이름·상하의·성별·계절의 패턴이 이미 있습니다." }, async (request, _, userId) => {
  const { fields, files } = await readForm(request);
  const pattern = await prisma.pattern.create({ data: { ...patternSchema.parse(fields), ...await patternImage(files.image) }, select: { id: true } });
  await audit(userId, "PATTERN_CREATED", "Pattern", pattern.id);
  return { id: pattern.id };
});
