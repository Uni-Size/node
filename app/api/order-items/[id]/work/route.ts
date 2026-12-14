import { ApiError, adminHandler, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { OPEN_STATUSES } from "@/lib/orders";
import { workSchema } from "@/lib/schemas";

const nameTagTransitions = {
  NOT_REQUIRED: ["PENDING"],
  PENDING: ["IN_PROGRESS", "NOT_REQUIRED"],
  IN_PROGRESS: ["DONE"],
  DONE: ["IN_PROGRESS"],
};

export const PATCH = adminHandler<{ id: string }>({ P2025: "주문 품목을 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { type, status, note } = workSchema.parse(await readJson(request));
  await prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({
      where: { id },
      include: { order: { select: { status: true, student: { select: { schoolId: true } } } }, sku: { select: { productId: true } } },
    });
    if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    if (!OPEN_STATUSES.includes(item.order.status) || item.receivedQty > 0) throw new ApiError(409, "준비 완료 또는 수령한 품목은 작업을 바꿀 수 없습니다.");

    let nameTagAttachmentQty = item.nameTagAttachmentQty;
    if (type === "nameTag") {
      if (status === item.nameTag) return;
      if (!nameTagTransitions[item.nameTag].includes(status)) throw new ApiError(409, "현재 명찰 작업 상태에서는 처리할 수 없습니다.");
      if (status === "NOT_REQUIRED") nameTagAttachmentQty = 0;
      if (item.nameTag === "NOT_REQUIRED") {
        const setting = await tx.schoolProduct.findUnique({
          where: { schoolId_productId: { schoolId: item.order.student.schoolId, productId: item.sku.productId } },
          select: { nameTagRequired: true, school: { select: { nameTagsEnabled: true } } },
        });
        if (!setting?.school.nameTagsEnabled || !setting.nameTagRequired) throw new ApiError(409, "이 학교에서 명찰을 부착할 수 없는 품목입니다.");
        nameTagAttachmentQty = item.quantity;
      }
    }

    const resetPreparation = status === "PENDING" || status === "IN_PROGRESS";
    await tx.orderItem.update({
      where: { id },
      data: {
        ...(resetPreparation && { preparedQty: 0 }),
        ...(type === "alteration"
          ? { alteration: status, ...(note !== undefined && { alterationNote: note || null }), ...(status === "NOT_REQUIRED" && { alterationNote: null }) }
          : { nameTag: status, nameTagAttachmentQty }),
      },
    });
    await tx.auditLog.create({
      data: { userId, action: "WORK_UPDATED", entityType: "OrderItem", entityId: id, metadata: { type, status, ...(note !== undefined && { note }), ...(type === "nameTag" && { nameTagAttachmentQty }) } },
    });
  }, { isolationLevel: "Serializable" });
});
