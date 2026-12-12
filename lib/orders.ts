import { prisma } from "./prisma";

// 승인 = 예약. 재고 수량은 따지지 않는다(측정 기간에는 모자라도 받아 두고 나중에 맞춘다).
// 상태 조건부 변경이라 같은 주문을 동시에 두 번 승인해도 한 번만 바뀐다.
export async function approveOrder(orderId: string, actorId?: string) {
  const { count } = await prisma.order.updateMany({ where: { id: orderId, status: "PENDING_APPROVAL" }, data: { status: "APPROVED", approvedAt: new Date() } });
  if (count === 0) throw new Error("승인 대기 주문만 승인할 수 있습니다.");
  await prisma.auditLog.create({ data: { userId: actorId, action: "ORDER_APPROVED", entityType: "Order", entityId: orderId } });
}

// 주문 품목마다 나라 지원 수량을 나눈다. 지원 한도는 품목(product) 단위라, 같은 품목이 여러 줄이어도 합쳐서 한도까지만 지원한다.
export function splitSupported<T extends { productId: string; quantity: number }>(items: T[], supportByProduct: Map<string, number>) {
  const left = new Map(supportByProduct);
  return items.map((item) => {
    const supportedQty = Math.min(item.quantity, left.get(item.productId) ?? 0);
    left.set(item.productId, (left.get(item.productId) ?? 0) - supportedQty);
    return { ...item, supportedQty };
  });
}

// 학교 판매 품목 카드가 이 학생에게 보이는지. 학생 성별은 등록 폼 값("남"/"여"/"기타"), "기타"는 모두 본다.
export function visibleTo(productGender: "MALE" | "FEMALE" | "UNISEX", studentGender: string) {
  return productGender === "UNISEX" || studentGender === "기타" || productGender === (studentGender === "여" ? "FEMALE" : "MALE");
}
