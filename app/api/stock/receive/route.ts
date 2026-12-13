import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { syncOrderProgress } from "@/lib/orders";
import { RESERVED_STATUSES } from "@/lib/presentation";
import { stockReceiveSchema } from "@/lib/schemas";
import { fittingEnded } from "@/lib/school-filter";
import { allocate } from "@/lib/stock";

// 사이즈 단위 일괄 입고: 발주 대상 품목(예약 + 측정 종료일 지난 학교의 확인 전)을 들어온 개수만큼 재고 있음으로.
// 예약 품목을 먼저, 그다음 확인 전 품목. 각각 오래된 주문부터. 받아간 품목은 건드리지 않는다.
export const POST = adminHandler({}, async (request, _, userId) => {
  const { skuId, quantity, schoolId } = stockReceiveSchema.parse(await readJson(request));
  const { picked, left } = await prisma.$transaction(async (tx) => {
    const schools = await tx.school.findMany({ where: schoolId ? { id: schoolId } : undefined, select: { id: true, fittingEndsAt: true } });
    const ended = schools.filter((s) => fittingEnded(s)).map((s) => s.id);
    const items = await tx.orderItem.findMany({
      where: {
        skuId,
        receivedQty: 0,
        order: { status: { in: [...RESERVED_STATUSES] }, student: { schoolId: { in: schools.map((s) => s.id) } } },
        OR: [{ stock: "RESERVED" }, { stock: "UNCHECKED", order: { student: { schoolId: { in: ended } } } }],
      },
      select: { id: true, orderId: true, quantity: true, stock: true },
      orderBy: [{ order: { createdAt: "asc" } }, { id: "asc" }],
    });
    items.sort((a, b) => Number(a.stock !== "RESERVED") - Number(b.stock !== "RESERVED")); // 안정 정렬이라 주문 순서는 유지
    const result = allocate(items, quantity);
    if (result.picked.length === 0)
      throw new ApiError(409, items.length ? `입고할 수 있는 주문이 없습니다. 가장 작은 주문이 ${Math.min(...items.map((i) => i.quantity))}개입니다.` : "이 사이즈에 입고를 기다리는 주문이 없습니다.");
    await tx.orderItem.updateMany({ where: { id: { in: result.picked.map((i) => i.id) } }, data: { stock: "IN_STOCK" } });
    for (const orderId of new Set(result.picked.map((i) => i.orderId))) await syncOrderProgress(tx, orderId);
    return result;
  });
  await audit(userId, "STOCK_RECEIVED", "Sku", skuId, { quantity, left, items: picked.map((i) => i.id) });
  return { notice: `${quantity - left}개 입고 처리(주문 품목 ${picked.length}줄)${left ? ` · ${left}개는 맞는 주문이 없어 남았습니다` : ""}` };
});
