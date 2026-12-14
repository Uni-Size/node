import { revalidatePath } from "next/cache";
import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { newSchoolProductSchema, schoolProductSchema } from "@/lib/schemas";

// 학교에 품목 연결 + 가격·지원 수량·교체 수령 품목 지정. 이미 연결돼 있으면 그 값만 바꾼다(추가·수정 겸용).
// 가격 변경은 이후 주문부터 적용된다. 기존 주문은 OrderItem.unitPrice에 주문 당시 가격이 남아 있다.
export const POST = adminHandler<{ id: string }>({ P2003: "학교나 품목을 찾을 수 없습니다." }, async (request, { id: schoolId }, userId) => {
  const body = await readJson(request);
  if (body?.action === "create") {
    const { price, supportedQty, gender, nameTagRequired, ...productFields } = newSchoolProductSchema.parse(body);
    const product = await prisma.product.create({
      data: {
        ...productFields,
        schools: { create: { schoolId, price, supportedQty, gender, nameTagRequired } },
      },
      select: { id: true },
    });
    await audit(userId, "PRODUCT_CREATED", "Product", product.id, { schoolId });
    revalidatePath(`/admin/catalog/schools/${schoolId}`);
    return product;
  }
  const { productId, price, supportedQty, gender, nameTagRequired } = schoolProductSchema.parse(body);
  // 교체 대상은 체크박스 이름 "exchange-<품목ID>"로 들어온다(같은 이름 여러 개는 폼 JSON 변환에서 하나만 남기 때문).
  const exchangeTo = Object.keys(body ?? {}).filter((k) => k.startsWith("exchange-") && body[k]).map((k) => k.slice("exchange-".length));
  await prisma.$transaction(async (tx) => {
    const [self, targets] = await Promise.all([
      tx.product.findUniqueOrThrow({
        where: { id: productId }, select: { itemType: true, pattern: { select: { part: true } } },
      }),
      tx.schoolProduct.findMany({
        where: { schoolId, productId: { in: exchangeTo } },
        select: { productId: true, product: { select: { itemType: true, pattern: { select: { part: true } } } } },
      }),
    ]);
    if (targets.length !== exchangeTo.length || targets.some((t) => t.productId === productId || t.product.pattern.part !== self.pattern.part)) {
      throw new ApiError(400, "교체 품목은 이 학교에서 판매하는 같은 착용 부위의 다른 품목만 고를 수 있습니다.");
    }
    const reverseType = self.itemType === "바지" ? "치마" : self.itemType === "치마" ? "바지" : null;
    const reciprocal = reverseType ? targets.filter(({ product }) => product.itemType === reverseType) : [];

    await tx.schoolProduct.upsert({
      where: { schoolId_productId: { schoolId, productId } },
      create: { schoolId, productId, price, supportedQty, gender, nameTagRequired },
      update: { price, supportedQty, gender, nameTagRequired },
    });
    await tx.schoolProductExchange.deleteMany({
      where: {
        schoolId,
        OR: [
          { fromProductId: productId },
          ...(reverseType ? [{ toProductId: productId, from: { product: { itemType: reverseType } } }] : []),
        ],
      },
    });
    await tx.schoolProductExchange.createMany({ data: [
      ...exchangeTo.map((toProductId) => ({ schoolId, fromProductId: productId, toProductId })),
      ...reciprocal.map(({ productId: fromProductId }) => ({ schoolId, fromProductId, toProductId: productId })),
    ] });
  }, { isolationLevel: "Serializable" });
  await audit(userId, "SCHOOL_PRODUCT_SAVED", "School", schoolId);
  revalidatePath(`/admin/catalog/schools/${schoolId}`);
});
