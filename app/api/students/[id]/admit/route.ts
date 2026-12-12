import { ApiError, adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

// 스태프가 매장 입장을 승인한다. 승인 후 학생 화면이 사이즈 선택으로 바뀐다. 두 번 눌러도 처음 시각을 유지.
export const POST = adminHandler<{ id: string }>({}, async (_, { id }, userId) => {
  const { count } = await prisma.student.updateMany({ where: { id, admittedAt: null }, data: { admittedAt: new Date() } });
  if (count === 0 && !await prisma.student.findUnique({ where: { id }, select: { id: true } })) throw new ApiError(404, "학생을 찾을 수 없습니다.");
  if (count > 0) await audit(userId, "STUDENT_ADMITTED", "Student", id);
});
