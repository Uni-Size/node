import Link from "next/link";
import { notFound } from "next/navigation";
import type { WorkStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bySize, allocationLabel, allocationVariant, orderStatusLabel, statusVariant, workStatusLabel, workVariant } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { ApiButton } from "@/components/api-form";
import { OrderActions } from "@/components/order-actions";
import { WorkControl } from "@/components/work-control";
import { ItemEditor } from "@/components/item-editor";
import { OPEN_STATUSES, readyToHand } from "@/lib/orders";
import { OrderSlip, slipInclude } from "@/components/order-slip";

export const dynamic = "force-dynamic";

const busy = (s: WorkStatus) => s === "PENDING" || s === "IN_PROGRESS";
const day = (d: Date | null) => (d ? d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : null);

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await prisma.order.findUnique({
    where: { id },
    include: { ...slipInclude, receipts: true },
  });
  if (!order) notFound();
  // 승인 전에는 스태프가 사이즈·수량을 고칠 수 있다(같은 품목의 사이즈 목록)
  const editable = order.status === "PENDING_APPROVAL";
  const skusByProduct = new Map<string, { id: string; size: string }[]>();
  if (editable) for (const s of await prisma.sku.findMany({ where: { productId: { in: order.items.map((i) => i.sku.productId) } }, select: { id: true, size: true, productId: true } }))
    skusByProduct.set(s.productId, [...(skusByProduct.get(s.productId) ?? []), s].sort((a, b) => bySize(a.size, b.size)));

  // 작업(수선·명찰)은 준비 완료 전까지, 품목 준비는 재고 배정 후부터 바꿀 수 있다(각 API와 같은 기준).
  // 발주 대기 품목이 남아 있어도(APPROVED·일부 수령) 재고가 배정된 품목은 먼저 준비해 넘겨줄 수 있다.
  const workEditable = OPEN_STATUSES.includes(order.status);
  const preparing = OPEN_STATUSES.includes(order.status);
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
    if (i.receivedQty >= i.quantity) return <Badge size="small" variant="success">수령 완료</Badge>;
    if (preparing && i.allocation !== "ALLOCATED") return <span className="text-12 text-gray-500">입고 대기</span>;
    if (!preparing) return done ? <Badge size="small" variant="success">준비 완료</Badge> : <span className="text-12 text-gray-400">-</span>;
    if (done) return (
      <div className="flex items-center gap-2"><Badge size="small" variant="success">준비 완료</Badge><ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: false }} label="취소" variant="muted" /></div>
    );
    if (busy(i.alteration) || busy(i.nameTag)) return <span className="text-12 text-gray-500">작업 완료 후 준비</span>;
    return <ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: true }} label="준비 완료" />;
  };

  // 현장 결제: 지원분을 뺀 개수만 결제 대상. 취소 주문은 바꿀 수 없다.
  const pay = (i: Item) => {
    const payable = i.quantity - i.supportedQty;
    if (payable === 0) return <span className="text-12 text-gray-400">지원</span>;
    const url = `/api/order-items/${i.id}/payment`;
    const done = i.paidQty >= payable;
    return (
      <div className="flex items-center gap-2 whitespace-nowrap">
        <Badge size="small" variant={done ? "success" : "warning"}>{i.paidQty}/{payable}</Badge>
        {order.status !== "CANCELLED" && <>
          {i.paidQty > 0 && <ApiButton url={url} body={{ paidQty: i.paidQty - 1 }} label="−1" variant="muted" />}
          {!done && <ApiButton url={url} body={{ paidQty: i.paidQty + 1 }} label="+1" variant="muted" />}
          {!done && <ApiButton url={url} body={{ paidQty: payable }} label="결제 완료" />}
        </>}
      </div>
    );
  };

  const columns: Column<Item>[] = [
    { key: "item", header: "품목", render: (i) => editable
      ? <ItemEditor key={`${i.skuId}-${i.quantity}`} id={i.id} name={i.sku.product.name} skuId={i.skuId} quantity={i.quantity} skus={skusByProduct.get(i.sku.productId) ?? []} />
      : <span className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b> × {i.quantity}</span> },
    { key: "allocation", header: "재고", render: (i) => <Badge size="small" variant={allocationVariant[i.allocation]}>{allocationLabel[i.allocation]}</Badge> },
    { key: "payment", header: "결제", render: pay },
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
            {order.student.name} · <Link href={`/admin/orders?school=${order.student.school.id}`} className="hover:underline">{order.student.school.name}</Link>
          </p>
          <p className="mt-1 text-12 text-gray-400">{timeline.map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-3">
          <OrderActions id={order.id} status={order.status} handover={order.items.filter(readyToHand).length} />
          <Link href="/admin/orders" className={buttonClass("outline", "small")}>주문 목록</Link>
        </div>
      </header>

      <section className="mt-7 grid gap-6 xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)] xl:items-start">
        <OrderSlip order={order} staff />
        <div>
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-16 font-semibold text-gray-900">작업 처리</h2>
          {preparing && <span className="text-13 text-gray-600">준비 <b>{prepared}</b> / {order.items.length} · 모두 준비되면 자동으로 수령 가능이 됩니다. 입고 대기 품목이 있어도 준비된 품목은 먼저 수령 처리할 수 있습니다</span>}
        </div>
        <Table columns={columns} data={order.items} getRowKey={(i) => i.id} />
        {order.receipts.length > 0 && <p className="mt-3 text-12 text-gray-500">수령인: {order.receipts.map((r) => `${r.receiverName} (${day(r.createdAt)})`).join(", ")}</p>}
        </div>
      </section>
    </>
  );
}
