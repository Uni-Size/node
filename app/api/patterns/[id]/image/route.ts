import { requireStaff } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { imageTypes } from "@/lib/schemas";

// 업로드는 래스터 이미지만 받고, 기본 아이콘은 SVG로 저장한다.
// 주소에 ?v=updatedAt을 붙여 쓰므로 바뀌면 새 주소가 되어 오래 캐시해도 된다.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireStaff()) return new Response(null, { status: 401 });
  const { id } = await params;
  const pattern = await prisma.pattern.findUnique({ where: { id }, select: { image: true, imageType: true } });
  if (!pattern?.image || !pattern.imageType) return new Response(null, { status: 404 });
  const isSvg = pattern.imageType === "image/svg+xml";
  if (!isSvg && !imageTypes.includes(pattern.imageType)) return new Response(null, { status: 404 });
  const headers = new Headers({
    "content-type": pattern.imageType,
    "x-content-type-options": "nosniff",
    "cache-control": "private, max-age=31536000, immutable",
  });
  if (isSvg) headers.set("content-security-policy", "default-src 'none'; sandbox");
  return new Response(pattern.image, {
    headers,
  });
}
