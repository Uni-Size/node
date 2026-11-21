import Link from "next/link";
import { notFound } from "next/navigation";
import type { WorkStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { allocationLabel, allocationVariant, orderStatusLabel, statusVariant, workStatusLabel, workVariant } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { ApiButton } from "@/components/api-form";
import { OrderActions } from "@/components/order-actions";
import { WorkControl } from "@/components/work-control";

export const dynamic = "force-dynamic";

const busy = (s: WorkStatus) => s === "PENDING" || s === "IN_PROGRESS";
const day = (d: Date | null) => (d ? d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : null);

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await prisma.order.findUnique({
    where: { id },
    include: { student: { include: { school: { select: { id: true, name: true } } } }, items: { include: { sku: { include: { product: { select: { name: true } } } } }, orderBy: { id: "asc" } }, receipts: true },
  });
  if (!order) notFound();
  const fromIds = order.items.flatMap((i) => i.exchangedFromProductId ?? []);
  const fromName = new Map((await prisma.product.findMany({ where: { id: { in: fromIds } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));

  // 작업(수선·명찰)은 준비 완료 전까지, 품목 준비는 재고 배정 후부터 바꿀 수 있다(각 API와 같은 기준).
  const workEditable = ["APPROVED", "ALLOCATED", "PREPARING"].includes(order.status);
  const preparing = order.status === "ALLOCATED" || order.status === "PREPARING";
  const prepared = order.items.filter((i) => i.preparedQty >= i.quantity).length;
  type Item = (typeof order.items)[number];
  const label = (i: Item) => `${order.student.name} ${i.sku.product.name}`;
  const work = (i: Item, type: "alteration" | "nameTag") => {
    const status = type === "alteration" ? i.alteration : i.nameTag;
    if (workEditable) return <WorkControl id={i.id} type={type} status={status} note={type === "alteration" ? i.alterationNote : undefined} label={label(i)} />;
    return status === "NOT_REQUIRED" ? <span className="text-12 text-gray-400">없음</span> : <Badge size="small" variant={workVariant[status]}>{workStatusLabel[status]}</Badge>;
  };
  const prep = (i: Item) => {
    const done = i.preparedQty >= i.quantity;
    if (!preparing) return done ? <Badge size="small" variant="success">준비 완료</Badge> : <span className="text-12 text-gray-400">-</span>;
    if (done) return (
      <div className="flex items-center gap-2"><Badge size="small" variant="success">준비 완료</Badge><ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: false }} label="취소" variant="muted" /></div>
    );
    if (busy(i.alteration) || busy(i.nameTag)) return <span className="text-12 text-gray-500">작업 완료 후 준비</span>;
    return <ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: true }} label="준비 완료" />;
  };

  const columns: Column<Item>[] = [
    { key: "item", header: "품목", render: (i) => <span className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b>{i.fulfillment === "DELIVERY" && <span className="ml-1.5"><Badge size="small" variant="info">택배</Badge></span>}{i.exchangedFromProductId && <span className="ml-1.5"><Badge size="small" variant="warning">{fromName.get(i.exchangedFromProductId)} → 교체</Badge></span>}</span> },
    { key: "supported", header: "지원", align: "right", render: (i) => (i.supportedQty > 0 ? `${i.supportedQty}개` : <span className="text-gray-400">-</span>) },
    { key: "extra", header: "추가 구입", align: "right", render: (i) => (i.quantity > i.supportedQty ? `${i.quantity - i.supportedQty}개` : <span className="text-gray-400">-</span>) },
    { key: "price", header: "결제 금액", align: "right", render: (i) => `${((i.quantity - i.supportedQty) * i.unitPrice).toLocaleString("ko-KR")}원` },
    { key: "allocation", header: "재고", render: (i) => <Badge size="small" variant={allocationVariant[i.allocation]}>{allocationLabel[i.allocation]}</Badge> },
    { key: "alteration", header: "수선", render: (i) => work(i, "alteration") },
    { key: "nameTag", header: "명찰", render: (i) => work(i, "nameTag") },
    { key: "prepare", header: "준비", render: prep },
  ];

  const timeline = [["주문", day(order.createdAt)], ["승인", day(order.approvedAt)], ["수령 가능", day(order.readyAt)], ["수령", day(order.receivedAt)]].filter(([, v]) => v);
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-20 sm:text-24 font-bold text-gray-900">
            {order.orderNumber} <Badge variant={statusVariant(order.status)}>{orderStatusLabel[order.status]}</Badge>
          </h1>
          <p className="mt-1 text-13 text-gray-500">
            {order.student.name} · <Link href={`/admin/orders?school=${order.student.school.id}`} className="hover:underline">{order.student.school.name}</Link> · 보호자 {order.student.guardianPhone}
          </p>
          <p className="mt-1 text-12 text-gray-400">{timeline.map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-3">
          <OrderActions id={order.id} status={order.status} />
          <Link href="/admin/orders" className={buttonClass("outline", "small")}>주문 목록</Link>
        </div>
      </header>

      <section className="mt-7">
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-16 font-semibold text-gray-900">주문 품목</h2>
          {preparing && <span className="text-13 text-gray-600">준비 <b>{prepared}</b> / {order.items.length} · 모두 준비되면 자동으로 수령 가능이 됩니다</span>}
        </div>
        <Table columns={columns} data={order.items} getRowKey={(i) => i.id} />
        {order.shippingFee > 0 && <p className="mt-3 text-13 text-gray-600">택배비 {order.shippingFee.toLocaleString("ko-KR")}원 · 배송지 {order.deliveryAddress}</p>}
        {order.receipts.length > 0 && <p className="mt-3 text-12 text-gray-500">수령인: {order.receipts.map((r) => `${r.receiverName} (${day(r.createdAt)})`).join(", ")}</p>}
      </section>
    </>
  );
}
