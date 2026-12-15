import { ApiError, audit, customerOrStaffHandler, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { EDITABLE_STATUSES } from "@/lib/orders";
import { customerDeliveryAddressSchema } from "@/lib/schemas";

// 택배 주소 입력: 매장에서 품목을 택배로 바꾸면 학생 주문 현황 화면의 주문서(결제 금액 위)에서 받는다. 스태프가 그 화면을 열어도 입력할 수 있다.
export const POST = customerOrStaffHandler<{ id: string }>({ P2025: "주문을 찾을 수 없습니다." }, async (request, { id }, userId, staff) => {
  const { deliveryAddress } = customerDeliveryAddressSchema.parse(await readJson(request));
  const order = await prisma.order.findUnique({ where: { id }, select: { status: true, student: { select: { userId: true } } } });
  if (!order || (!staff && order.student.userId !== userId)) throw new ApiError(404, "주문을 찾을 수 없습니다.");
  if (!EDITABLE_STATUSES.includes(order.status)) throw new ApiError(409, "수령 완료·취소된 주문은 주소를 바꿀 수 없습니다.");
  await prisma.order.update({ where: { id }, data: { deliveryAddress } });
  await audit(userId, staff ? "ORDER_DELIVERY_ADDRESS" : "CUSTOMER_DELIVERY_ADDRESS", "Order", id);
});
