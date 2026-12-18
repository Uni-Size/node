import { notFound, redirect } from "next/navigation";
import { logStaffView } from "@/lib/admin-api";
import { BackLink } from "@/components/back-link";
import { GenderBadge } from "@/components/ui/Badge";
import { OrderCreateForm } from "@/components/order-create-form";
import { loadOrderStudent, orderProducts } from "@/lib/order-catalog";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// 어드민 구입 입력: 학생 대신 사이즈·수량·수선을 골라 주문을 넣는다(입장 승인 전이면 함께 승인). 진행 중 주문이 있으면 그 주문 상세로.
export default async function AdminNewOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = await logStaffView(`/admin/students/${id}/order`);
  const student = await loadOrderStudent(id);
  if (!student) notFound();
  const active = await prisma.order.findFirst({ where: { studentId: student.id, status: { notIn: ["CANCELLED", "RECEIVED"] } }, select: { id: true } });
  if (active) redirect(`/admin/orders/${active.id}`);
  const products = await orderProducts(student);
  return (
    <>
      <header>
        <h1 className="flex items-center gap-2 text-20 sm:text-24 font-bold text-gray-900"><BackLink href="/admin/students" label="학생 관리" back />{student.name} 학생 구입 입력</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-13 text-gray-500"><GenderBadge gender={student.gender} /> {student.school.name} · {student.heightCm ?? "-"}cm · {student.weightKg ?? "-"}kg</p>
      </header>
      <section className="mt-7 max-w-xl p-6 bg-white border border-gray-200 rounded-xl">
        <OrderCreateForm key={student.id} studentId={student.id} guardianId={student.userId ?? staff.id} products={products} nameTagsEnabled={student.school.nameTagsEnabled} nameTagBundle={{ size: student.school.nameTagBundleSize, price: student.school.nameTagBundlePrice }} staff />
      </section>
    </>
  );
}
