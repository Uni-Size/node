import { logStaffView } from "@/lib/admin-api";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { orderStatusLabel, statusVariant } from "@/lib/presentation";
import { Badge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { WorkControl } from "@/components/work-control";
import { SchoolFilter } from "@/components/school-filter";
import { loadSchoolFilter } from "@/lib/school-filter";
import { OPEN_STATUSES } from "@/lib/orders";

export const dynamic = "force-dynamic";

// 준비가 끝나기 전 주문의 품목만 다룬다(work API와 같은 기준).
const active = (schoolId?: string): Prisma.OrderItemWhereInput => ({ order: { status: { in: OPEN_STATUSES }, ...(schoolId && { student: { schoolId } }) } });
// 진행도는 체크하지 않는다: 수선 내용이나 명찰 부착 신청이 있고 아직 받아가지 않은 품목을 모아 보여 준다
const needsWork: Prisma.OrderItemWhereInput = { receivedQty: 0, OR: [{ alterationNote: { not: null } }, { nameTag: { not: "NOT_REQUIRED" } }] };

export default async function WorkPage({ searchParams }: { searchParams: Promise<{ view?: string; school?: string }> }) {
  const params = await searchParams;
  await logStaffView("/admin/orders/work", params);
  const all = params.view === "all";
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  const activeOrder = active(schoolId);
  const q = schoolId ? `school=${schoolId}` : "";
  const [items, workCount, activeCount] = await Promise.all([
    prisma.orderItem.findMany({
      where: all ? activeOrder : { AND: [activeOrder, needsWork] },
      orderBy: { order: { createdAt: "desc" } },
      include: { order: { include: { student: { include: { school: { select: { name: true, nameTagsEnabled: true, products: { where: { nameTagRequired: true }, select: { productId: true } } } } } } } }, sku: { include: { product: { select: { name: true } } } } },
    }),
    prisma.orderItem.count({ where: { AND: [activeOrder, needsWork] } }),
    prisma.orderItem.count({ where: activeOrder }),
  ]);

  const columns: Column<(typeof items)[number]>[] = [
    { key: "order", header: "주문", render: (i) => (
      <div className="whitespace-nowrap">
        <Link href={`/admin/orders/${i.orderId}`} className="font-semibold text-primary-600 hover:underline">{i.order.orderNumber}</Link>
        <div className="mt-1"><Badge size="small" variant={statusVariant(i.order.status)}>{orderStatusLabel[i.order.status]}</Badge></div>
      </div>
    ) },
    { key: "student", header: "학생", render: (i) => <div className="whitespace-nowrap">{i.order.student.name}<small className="block text-11 text-gray-500">{i.order.student.school.name}</small></div> },
    { key: "item", header: "품목", render: (i) => <div className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b><small className="block text-11 text-gray-500">{i.quantity}개</small></div> },
    { key: "alteration", header: "수선", render: (i) => i.alterationNote ? <span className="text-12 text-gray-700">{i.alterationNote}</span> : <span className="text-12 text-gray-400">-</span> },
    { key: "nameTag", header: "명찰", render: (i) => <WorkControl id={i.id} status={i.nameTag} attachmentQty={i.nameTagAttachmentQty} readOnly={i.receivedQty > 0} requestQty={i.order.student.school.nameTagsEnabled && i.order.student.school.products.some(({ productId }) => productId === i.sku.productId) ? i.quantity : 0} label={`${i.order.student.name} ${i.sku.product.name}`} /> },
  ];

  const tab = (active: boolean) => `flex items-center gap-1.5 pb-2.5 whitespace-nowrap ${active ? "-mb-px border-b-2 border-primary-900 font-semibold text-primary-900" : "text-gray-500 hover:text-gray-900"}`;
  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">수선·명찰{school && <small className="ml-2 text-14 font-medium text-gray-500">{school.name}</small>}</h1>
        <p className="mt-1 text-13 text-gray-500">수령 완료 전 주문의 수선 내용과 명찰 부착 신청입니다. 진행도는 체크하지 않으며, 준비·수령을 막지 않아요.</p>
      </header>
      <div className="flex justify-end mt-7"><SchoolFilter schools={schools} value={schoolId} /></div>
      <nav className="flex gap-6 mt-3 mb-3 border-b border-gray-200 text-13" aria-label="품목 보기">
        <Link href={`/admin/orders/work${q && `?${q}`}`} className={tab(!all)}>수선·명찰 있음 <span className="px-1.5 rounded-full bg-gray-100 text-11 text-gray-600">{workCount}</span></Link>
        <Link href={`/admin/orders/work?view=all${q && `&${q}`}`} className={tab(all)}>진행 중 주문 전체 <span className="px-1.5 rounded-full bg-gray-100 text-11 text-gray-600">{activeCount}</span></Link>
      </nav>
      <Table columns={columns} data={items} getRowKey={(i) => i.id}
        emptyMessage={all ? "준비 중인 주문 품목이 없습니다." : <>수선 내용이나 명찰 부착 신청이 있는 품목이 없습니다. 명찰을 신청하려면 <Link href={`/admin/orders/work?view=all${q && `&${q}`}`} className="font-semibold text-primary-600">진행 중 주문 전체</Link>에서 &lsquo;신청&rsquo;을 누르세요.</>} />
    </>
  );
}
