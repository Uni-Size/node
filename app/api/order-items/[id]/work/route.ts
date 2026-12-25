import { ApiError, adminHandler, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { OPEN_STATUSES } from "@/lib/orders";
import { workSchema } from "@/lib/schemas";

// 명찰 부착 신청(PENDING)·취소(NOT_REQUIRED). 진행도는 체크하지 않고 준비·수령도 막지 않는다.
export const PATCH = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { status } = workSchema.parse(await readJson(request));
  await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({
      where: { id },
      include: { order: { select: { status: true, student: { select: { schoolId: true } } } }, sku: { select: { productId: true } } },
    });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    if (!OPEN_STATUSES.includes(item.order.status) || item.receivedQty > 0) throw new ApiError(409, "수령한 품목은 명찰 신청을 바꿀 수 없습니다.");
    if (status === item.nameTag) return;

    if (status === "PENDING") {
      if (item.nameTag !== "NOT_REQUIRED") throw new ApiError(409, "이미 명찰 부착을 신청한 품목입니다.");
      const setting = await tx.schoolProduct.findUnique({
        where: { schoolId_productId: { schoolId: item.order.student.schoolId, productId: item.sku.productId } },
        select: { nameTagRequired: true, school: { select: { nameTagsEnabled: true } } },
      });
      if (!setting?.school.nameTagsEnabled || !setting.nameTagRequired) throw new ApiError(409, "이 학교에서 명찰을 부착할 수 없는 품목입니다.");
    } else if (item.nameTag !== "PENDING") throw new ApiError(409, "이미 작업한 명찰은 취소할 수 없습니다.");

    const nameTagAttachmentQty = status === "PENDING" ? item.quantity : 0;
    await tx.orderItem.update({ where: { id }, data: { nameTag: status, nameTagAttachmentQty } });
    await tx.auditLog.create({
      data: { userId, action: "WORK_UPDATED", entityType: "OrderItem", entityId: id, metadata: { type: "nameTag", status, nameTagAttachmentQty } },
    });
  }, { isolationLevel: "Serializable" });
});
