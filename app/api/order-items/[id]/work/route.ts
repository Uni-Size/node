import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { OPEN_STATUSES } from "@/lib/orders";
import { workSchema } from "@/lib/schemas";

// 준비가 끝나기 전 주문만 작업을 바꿀 수 있다(수령 가능 이후에 작업이 생기면 상태가 꼬인다).
const editable: string[] = OPEN_STATUSES;

export const PATCH = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { type, status, note } = workSchema.parse(await readJson(request));
  const item = await prisma.orderItem.findUnique({ where: { id }, select: { order: { select: { status: true } } } });
  if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
  if (!editable.includes(item.order.status)) throw new ApiError(409, "준비 완료 전 주문만 작업을 바꿀 수 있습니다.");
  await prisma.orderItem.update({
    where: { id },
    data: type === "alteration"
      ? { alteration: status, ...(note !== undefined && { alterationNote: note || null }), ...(status === "NOT_REQUIRED" && { alterationNote: null }) }
      : { nameTag: status },
  });
  // 준비 끝난 품목에 작업이 다시 생기면 준비를 되돌린다(작업 후 다시 준비 완료해야 함)
  if (status === "PENDING" || status === "IN_PROGRESS") await prisma.orderItem.update({ where: { id }, data: { preparedQty: 0 } });
  await audit(userId, "WORK_UPDATED", "OrderItem", id, { type, status, ...(note !== undefined && { note }) });
});
