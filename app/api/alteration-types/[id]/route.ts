import { adminHandler, audit } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

export const DELETE = adminHandler<{ id: string }>({ P2025: "수선 종류를 찾을 수 없습니다.", P2003: "이 수선을 지정한 패턴이 있어 삭제할 수 없습니다. 패턴에서 먼저 '불가'로 바꿔주세요." }, async (_, { id }, userId) => {
  await prisma.alterationType.delete({ where: { id }, select: { id: true } });
  await audit(userId, "ALTERATION_TYPE_DELETED", "AlterationType", id);
});
