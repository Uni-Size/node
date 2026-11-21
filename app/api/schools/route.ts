import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { schoolSchema } from "@/lib/schemas";

export const POST = adminHandler({ P2002: "같은 연도에 이미 등록된 학교입니다." }, async (request, _, userId) => {
  const school = await prisma.school.create({ data: schoolSchema.parse(await readJson(request)) });
  await audit(userId, "SCHOOL_CREATED", "School", school.id);
  return { id: school.id };
});
