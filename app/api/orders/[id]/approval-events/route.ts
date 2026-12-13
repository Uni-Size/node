import { getCurrentUser, requireStaff } from "@/lib/auth";
import { awaitingOrderApproval, orderApprovalStream } from "@/lib/order-approval-events";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const user = staff ?? await getCurrentUser("customer");
  if (!user) return new Response(null, { status: 401 });

  const { id } = await params;
  const order = await prisma.order.findUnique({
    where: { id },
    select: { student: { select: { userId: true } } },
  });
  if (!order || (!staff && order.student.userId !== user.id)) return new Response(null, { status: 404 });

  const stream = orderApprovalStream(id, request.signal, async () => {
    const current = await prisma.order.findUnique({ where: { id }, select: { status: true } });
    return !!current && awaitingOrderApproval(current.status);
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
