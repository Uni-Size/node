import { adminHandler, audit, readForm } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { patternAlterations, patternImage, patternSchema } from "@/lib/schemas";
import { parseSizeChart, validateWaistSizeChart } from "@/lib/size-chart";

export const POST = adminHandler({ P2002: "같은 이름·상하의·성별·계절의 패턴이 이미 있습니다.", P2003: "없는 수선 종류가 포함되어 있습니다. 새로고침 후 다시 시도해주세요." }, async (request, _, userId) => {
  const { fields, files } = await readForm(request);
  const pattern = await prisma.pattern.create({ data: { ...patternSchema.parse(fields), waistSizeChart: validateWaistSizeChart(fields.waistSizeChart), ...await patternImage(files.image), alterations: { create: patternAlterations(fields) }, sizes: { create: parseSizeChart(fields.sizeChart) } }, select: { id: true } });
  await audit(userId, "PATTERN_CREATED", "Pattern", pattern.id);
  return { id: pattern.id };
});
