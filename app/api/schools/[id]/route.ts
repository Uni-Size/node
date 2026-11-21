import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { schoolSchema } from "@/lib/schemas";

type Params = { id: string };
const notFound = "학교를 찾을 수 없습니다.";

export const PATCH = adminHandler<Params>({ P2025: notFound, P2002: "같은 연도에 이미 등록된 학교입니다." }, async (request, { id }, userId) => {
  await prisma.school.update({ where: { id }, data: schoolSchema.parse(await readJson(request)) });
  await audit(userId, "SCHOOL_UPDATED", "School", id);
});

export const DELETE = adminHandler<Params>({ P2025: notFound, P2003: "등록된 학생이나 취급 품목이 있어 삭제할 수 없습니다." }, async (_, { id }, userId) => {
  await prisma.school.delete({ where: { id } });
  await audit(userId, "SCHOOL_DELETED", "School", id);
});
