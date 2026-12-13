import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { addItem, changeItem } from "@/lib/orders";
import { orderItemsBatchSchema } from "@/lib/schemas";

// 품목 수정 모드 저장: 추가 → 변경·삭제 순서로 한 트랜잭션에(하나라도 실패하면 아무것도 바뀌지 않는다).
// 추가를 먼저 해서 '마지막 줄을 빼고 다른 품목으로 바꾸기'가 된다. 줄 규칙은 addItem·changeItem 참고
// (스태프 추가: 필수 수선은 수선 대기로 넣고 작업 칸에서 적는다). 결제 차액은 결제 패널에서 처리한다.
export const POST = adminHandler<{ id: string }>({ P2002: "같은 사이즈 줄이 이미 있습니다. 그 줄의 수량을 바꿔주세요.", P2025: "주문을 찾을 수 없습니다." }, async (request, { id: orderId }, userId) => {
  const { changes, adds } = orderItemsBatchSchema.parse(await readJson(request));
  const log = await prisma.$transaction(async (tx) => {
    const own = await tx.orderItem.count({ where: { orderId, id: { in: changes.map((c) => c.id) } } });
    if (own !== new Set(changes.map((c) => c.id)).size) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
    const added = [];
    for (const a of adds) added.push({ id: await addItem(tx, orderId, a.skuId, a.quantity, null), ...a });
    const changed = [];
    for (const c of changes) { const before = await changeItem(tx, c.id, c.skuId, c.quantity); changed.push({ id: c.id, from: { skuId: before.skuId, quantity: before.quantity }, to: { skuId: c.skuId, quantity: c.quantity } }); }
    return { added, changed };
  }, { isolationLevel: "Serializable" });
  await audit(userId, "ORDER_ITEMS_EDITED", "Order", orderId, log);
});
