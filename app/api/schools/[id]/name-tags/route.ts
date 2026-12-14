import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminHandler, readJson } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

const settings = z.object({
  enabled: z.enum(["yes", "no"]).transform((value) => value === "yes"),
  bundleSize: z.coerce.number().int().min(0).max(100),
  bundlePrice: z.coerce.number().int().min(0).max(1_000_000),
}).refine(({ bundleSize, bundlePrice }) => bundleSize > 0 || bundlePrice === 0, {
  message: "공동구매를 운영하지 않으면 묶음 가격도 0원으로 입력해주세요.",
});

export const PATCH = adminHandler<{ id: string }>({ P2025: "학교를 찾을 수 없습니다." }, async (request, { id }, userId) => {
  const { enabled, bundleSize, bundlePrice } = settings.parse(await readJson(request));
  await prisma.$transaction([
    prisma.school.update({ where: { id }, data: { nameTagsEnabled: enabled, nameTagBundleSize: bundleSize, nameTagBundlePrice: bundlePrice } }),
    prisma.auditLog.create({ data: { userId, action: "SCHOOL_NAME_TAG_SETTINGS_UPDATED", entityType: "School", entityId: id } }),
  ]);
  revalidatePath(`/admin/catalog/schools/${id}`);
});
