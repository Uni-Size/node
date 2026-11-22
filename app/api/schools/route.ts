import { z } from "zod";
import { ApiError, adminHandler, audit, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { schoolSchema } from "@/lib/schemas";

// 학교(입학 연도) 추가. copyFrom이 있으면 그 입학 연도의 판매 품목(가격·필수·지원 수량·대상 성별)과 교체 수령 설정을 함께 복사한다.
export const POST = adminHandler({ P2002: "같은 연도에 이미 등록된 학교입니다." }, async (request, _, userId) => {
  const body = await readJson(request);
  const data = schoolSchema.parse(body);
  const { copyFrom } = z.object({ copyFrom: z.string().cuid().optional() }).parse(body);
  const source = copyFrom ? await prisma.school.findUnique({ where: { id: copyFrom }, include: { products: { include: { exchangesTo: true } } } }) : null;
  if (copyFrom && !source) throw new ApiError(404, "복제할 학교를 찾을 수 없습니다.");
  const school = await prisma.$transaction(async (tx) => {
    const created = await tx.school.create({ data });
    if (source) {
      await tx.schoolProduct.createMany({ data: source.products.map(({ productId, price, isRequired, supportedQty, gender }) => ({ schoolId: created.id, productId, price, isRequired, supportedQty, gender })) });
      await tx.schoolProductExchange.createMany({ data: source.products.flatMap((sp) => sp.exchangesTo.map(({ fromProductId, toProductId }) => ({ schoolId: created.id, fromProductId, toProductId }))) });
    }
    return created;
  });
  await audit(userId, "SCHOOL_CREATED", "School", school.id);
  return { id: school.id };
});
