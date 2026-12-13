import Link from "next/link";
import { notFound } from "next/navigation";
import type { WorkStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bySize, itemState, itemStateVariant, orderStatusLabel, paymentStateLabel, paymentVariant, RESERVED_STATUSES, statusVariant, workStatusLabel, workVariant } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { ApiButton } from "@/components/api-form";
import { OrderActions } from "@/components/order-actions";
import { WorkControl } from "@/components/work-control";
import { ItemEditor } from "@/components/item-editor";
import { ItemAdder } from "@/components/item-adder";
import { EditLockProvider } from "@/components/edit-lock";
import { EDITABLE_STATUSES, OPEN_STATUSES, altered, amountDue, lineLocked, paymentState, readyToHand, visibleTo } from "@/lib/orders";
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
  // 수령 완료·취소 전에는 스태프가 품목을 더하고, 결제·수령 전인 줄은 사이즈·수량을 고치거나 뺄 수 있다(각 API와 같은 기준)
  const editable = EDITABLE_STATUSES.includes(order.status);
  const skusByProduct = new Map<string, { id: string; size: string }[]>();
  const sellable = editable ? (await prisma.schoolProduct.findMany({ where: { schoolId: order.student.schoolId }, select: { price: true, gender: true, product: { select: { id: true, name: true, skus: { select: { id: true, size: true } } } } }, orderBy: { product: { name: "asc" } } })) : [];
  for (const sp of sellable) skusByProduct.set(sp.product.id, sp.product.skus.toSorted((a, b) => bySize(a.size, b.size)));
  // 이미 들어간 줄(교체 수령 등 카드에 안 보이는 품목 포함)도 사이즈를 바꿀 수 있게 목록을 채운다
  const missing = editable ? order.items.map((i) => i.sku.productId).filter((pid) => !skusByProduct.has(pid)) : [];
  if (missing.length) for (const s of await prisma.sku.findMany({ where: { productId: { in: missing } }, select: { id: true, size: true, productId: true } }))
    skusByProduct.set(s.productId, [...(skusByProduct.get(s.productId) ?? []), s].sort((a, b) => bySize(a.size, b.size)));
  const addable = sellable.filter((sp) => visibleTo(sp.gender, order.student.gender)).map((sp) => ({ id: sp.product.id, name: sp.product.name, price: sp.price, skus: skusByProduct.get(sp.product.id) ?? [] }));

  // 작업(수선·명찰)은 준비 완료 전까지, 품목 준비는 승인 후부터 바꿀 수 있다(각 API와 같은 기준).
  // 승인 후(일부 수령 포함) 품목마다 준비하고, 준비된 품목은 먼저 넘겨줄 수 있다.
  const workEditable = OPEN_STATUSES.includes(order.status);
  const preparing = OPEN_STATUSES.includes(order.status);
  const prepared = order.items.filter((i) => i.preparedQty >= i.quantity).length;
  const payment = paymentState(order.items);
  // 재고 확인은 승인 후 받아가기 전 품목만(재고 API와 같은 기준)
  const stockEditable = (RESERVED_STATUSES as readonly string[]).includes(order.status);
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
    if (!preparing) return done ? <Badge size="small" variant="success">준비 완료</Badge> : <span className="text-12 text-gray-400">-</span>;
    if (done) return (
      <div className="flex items-center gap-2"><Badge size="small" variant="success">준비 완료</Badge><ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: false }} label="취소" variant="muted" /></div>
    );
    if (busy(i.alteration) || busy(i.nameTag)) return <span className="text-12 text-gray-500">작업 완료 후 준비</span>;
    if (i.stock === "RESERVED") return <span className="text-12 text-gray-500">입고 후 준비</span>;
    return <ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: true }} label="준비 완료" lockable />;
  };

  // 현장 결제: 지원분을 뺀 개수만 결제 대상. 취소 주문·받아간 품목은 바꿀 수 없다.
  const pay = (i: Item) => {
    const payable = i.quantity - i.supportedQty;
    if (payable === 0) return <span className="text-12 text-gray-400">지원</span>;
    const url = `/api/order-items/${i.id}/payment`;
    const done = i.paidQty >= payable;
    return (
      <div className="flex items-center gap-2 whitespace-nowrap">
        <Badge size="small" variant={done ? "success" : "warning"}>{i.paidQty}/{payable}</Badge>
        {order.status !== "CANCELLED" && i.receivedQty === 0 && <>
          {i.paidQty > 0 && !altered(i) && <ApiButton url={url} body={{ paidQty: i.paidQty - 1 }} label="−1" variant="muted" lockable />}
          {!done && <ApiButton url={url} body={{ paidQty: i.paidQty + 1 }} label="+1" variant="muted" lockable />}
          {!done && <ApiButton url={url} body={{ paidQty: payable }} label="결제 완료" lockable />}
        </>}
      </div>
    );
  };

  // 재고 확인: 매장에 있으면 재고 있음, 없으면 예약(입고 대기). 입고되면 '입고'로 다시 재고 있음.
  const stockCell = (i: Item) => {
    const s = itemState(order.status, i);
    const badge = s ? <Badge size="small" variant={itemStateVariant(s)}>{s}</Badge> : <span className="text-12 text-gray-400">-</span>;
    if (!stockEditable || i.receivedQty > 0 || i.preparedQty >= i.quantity) return badge;
    const url = `/api/order-items/${i.id}/stock`;
    return (
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        {badge}
        {i.stock !== "IN_STOCK" && <ApiButton url={url} body={{ stock: "IN_STOCK" }} label={i.stock === "RESERVED" ? "입고" : "재고 있음"} variant="muted" />}
        {i.stock !== "RESERVED" && <ApiButton url={url} body={{ stock: "RESERVED" }} label="예약" variant="muted" />}
      </div>
    );
  };

  const columns: Column<Item>[] = [
    { key: "item", header: "품목", render: (i) => editable && i.receivedQty === 0 && !altered(i)
      ? <ItemEditor key={`${i.skuId}-${i.quantity}`} id={i.id} name={i.sku.product.name} skuId={i.skuId} quantity={i.quantity} skus={skusByProduct.get(i.sku.productId) ?? []} sizeOnly={lineLocked(i)} />
      : <span className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b> × {i.quantity}{altered(i) && i.receivedQty === 0 && <small className="block text-11 text-red-500">수선 진행 · 교환·환불 불가</small>}</span> },
    { key: "state", header: "재고·준비", render: stockCell },
    { key: "payment", header: "결제", render: pay },
    { key: "alteration", header: "수선", render: (i) => work(i, "alteration") },
    { key: "nameTag", header: "명찰", render: (i) => work(i, "nameTag") },
    { key: "prepare", header: "준비", render: prep },
  ];

  const timeline = [["주문", day(order.createdAt)], ["승인", day(order.approvedAt)], ["수령 가능", day(order.readyAt)], ["수령", day(order.receivedAt)]].filter(([, v]) => v);
  return (
    <EditLockProvider>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-20 sm:text-24 font-bold text-gray-900">
            {order.orderNumber} <Badge variant={statusVariant(order.status)}>{orderStatusLabel[order.status]}</Badge> <Badge variant={paymentVariant[payment]}>{paymentStateLabel[payment]}</Badge>
          </h1>
          <p className="mt-1 text-13 text-gray-500">
            {order.student.name} · <Link href={`/admin/orders?school=${order.student.school.id}`} className="hover:underline">{order.student.school.name}</Link>
          </p>
          <p className="mt-1 text-12 text-gray-400">{timeline.map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-3">
          <OrderActions id={order.id} status={order.status} handover={order.items.filter(readyToHand).length} payment={payment} due={amountDue(order.items)} />
          <Link href="/admin/orders" className={buttonClass("outline", "small")}>주문 목록</Link>
        </div>
      </header>

      <section className="mt-7 grid gap-6 xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)] xl:items-start">
        <OrderSlip order={order} staff />
        <div>
        <div className="flex items-end justify-between mb-3">
          <h2 className="text-16 font-semibold text-gray-900">작업 처리</h2>
          {preparing && <span className="text-13 text-gray-600">준비 <b>{prepared}</b> / {order.items.length} · 품목마다 재고를 확인(재고 있음·예약)하면 결제 대기가 됩니다. 결제가 끝나면 준비된 품목부터 수령할 수 있습니다</span>}
        </div>
        <Table columns={columns} data={order.items} getRowKey={(i) => i.id} />
        {editable && <ItemAdder orderId={order.id} products={addable} />}
        {editable && <p className="mt-2 text-12 text-gray-500">결제를 기록한 품목은 사이즈만 바꿀 수 있고, 수량을 바꾸거나 빼려면 결제를 −1로 되돌려 주세요. 수선이 들어간 품목과 받아간 품목은 교환·환불할 수 없습니다. 품목을 바꾸면 지원 수량을 다시 나눕니다.</p>}
        {order.receipts.length > 0 && <p className="mt-3 text-12 text-gray-500">수령인: {order.receipts.map((r) => `${r.receiverName} (${day(r.createdAt)})`).join(", ")}</p>}
        </div>
      </section>
    </EditLockProvider>
  );
}
