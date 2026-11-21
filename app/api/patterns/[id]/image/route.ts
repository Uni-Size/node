import { requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { imageTypes } from "@/lib/schemas";

// 패턴 이미지 원본. 저장할 때 PNG/JPG/WEBP만 받았지만, 응답 타입도 한 번 더 확인하고 nosniff로 내보낸다.
// 주소에 ?v=updatedAt을 붙여 쓰므로 바뀌면 새 주소가 되어 오래 캐시해도 된다.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireStaff()) return new Response(null, { status: 401 });
  const { id } = await params;
  const pattern = await prisma.pattern.findUnique({ where: { id }, select: { image: true, imageType: true } });
  if (!pattern?.image || !pattern.imageType || !imageTypes.includes(pattern.imageType)) return new Response(null, { status: 404 });
  return new Response(pattern.image, {
    headers: { "content-type": pattern.imageType, "x-content-type-options": "nosniff", "cache-control": "private, max-age=31536000, immutable" },
  });
}
