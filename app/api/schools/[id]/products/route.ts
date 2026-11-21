import { adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { schoolProductSchema } from "@/lib/schemas";

// 학교에 품목 연결 + 가격·필수 여부 지정. 이미 연결돼 있으면 가격·필수 여부만 바꾼다(추가·수정 겸용).
// 가격 변경은 이후 주문부터 적용된다. 기존 주문은 OrderItem.unitPrice에 주문 당시 가격이 남아 있다.
export const POST = adminHandler<{ id: string }>({ P2003: "학교나 품목을 찾을 수 없습니다." }, async (request, { id: schoolId }, userId) => {
  const { productId, price, isRequired } = schoolProductSchema.parse(await readJson(request));
  await prisma.schoolProduct.upsert({
    where: { schoolId_productId: { schoolId, productId } },
    create: { schoolId, productId, price, isRequired },
    update: { price, isRequired },
  });
  await audit(userId, "SCHOOL_PRODUCT_SAVED", "School", schoolId);
});
