import { adminHandler, audit, readForm } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { patternAlterations, patternImage, patternSchema } from "@/lib/schemas";
import { parseSizeChart, validateWaistSizeChart } from "@/lib/size-chart";

type Params = { id: string };
const notFound = "패턴을 찾을 수 없습니다.";

// 이미지 칸을 비워 두면 기존 이미지를 그대로 둔다. removeImage 체크 시 지운다.
export const PATCH = adminHandler<Params>({ P2025: notFound, P2002: "같은 이름·상하의·성별·계절의 패턴이 이미 있습니다.", P2003: "없는 수선 종류가 포함되어 있습니다. 새로고침 후 다시 시도해주세요." }, async (request, { id }, userId) => {
  const { fields, files } = await readForm(request);
  const image = (await patternImage(files.image)) ?? (fields.removeImage === "on" ? { image: null, imageType: null } : {});
  await prisma.pattern.update({ where: { id }, data: { ...patternSchema.parse(fields), waistSizeChart: validateWaistSizeChart(fields.waistSizeChart), ...image, alterations: { deleteMany: {}, create: patternAlterations(fields) }, sizes: { deleteMany: {}, create: parseSizeChart(fields.sizeChart) } }, select: { id: true } });
  await audit(userId, "PATTERN_UPDATED", "Pattern", id);
});

export const DELETE = adminHandler<Params>({ P2025: notFound, P2003: "이 패턴을 쓰는 품목이 있어 삭제할 수 없습니다." }, async (_, { id }, userId) => {
  await prisma.pattern.delete({ where: { id }, select: { id: true } });
  await audit(userId, "PATTERN_DELETED", "Pattern", id);
});
