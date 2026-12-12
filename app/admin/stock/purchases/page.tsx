import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { BACKORDER_STATUSES, suggestedPurchaseQuantity } from "@/lib/orders";
import { Badge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm } from "@/components/api-form";

export const dynamic = "force-dynamic";

const day = (d: Date | null) => (d ? d.toLocaleDateString("ko-KR") : "-");
const numberInput = "w-20 h-8 px-2 text-right text-13 border border-gray-200 rounded-md focus:outline-none focus:border-gray-400";

export default async function PurchasesPage() {
  const [waiting, openLines, orders] = await Promise.all([
    // 발주 대기 수요: 승인됐지만 재고가 없어 배정 못 한 품목
    prisma.orderItem.groupBy({ by: ["skuId"], where: { allocation: "BACKORDERED", order: { status: { in: BACKORDER_STATUSES } } }, _sum: { quantity: true } }),
    // 아직 안 들어온 발주 수량
    prisma.purchaseOrderItem.findMany({ where: { purchaseOrder: { status: "ORDERED" } }, select: { skuId: true, quantity: true, receivedQuantity: true } }),
    prisma.purchaseOrder.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { items: { select: { quantity: true, receivedQuantity: true } } } }),
  ]);

  const inbound = new Map<string, number>();
  for (const l of openLines) inbound.set(l.skuId, (inbound.get(l.skuId) ?? 0) + l.quantity - l.receivedQuantity);
  const skus = await prisma.sku.findMany({
    where: { id: { in: waiting.map((w) => w.skuId) } },
    include: { product: { select: { name: true } }, inventory: { select: { onHand: true, reserved: true } } },
  });
  const needs = skus
    .map((s) => {
      const demand = waiting.find((w) => w.skuId === s.id)?._sum.quantity ?? 0;
      const available = (s.inventory?.onHand ?? 0) - (s.inventory?.reserved ?? 0);
      const coming = inbound.get(s.id) ?? 0;
      return { ...s, demand, available, coming, suggested: suggestedPurchaseQuantity(demand, available, coming) };
    })
    .sort((a, b) => b.suggested - a.suggested || a.product.name.localeCompare(b.product.name, "ko") || a.size.localeCompare(b.size, "ko", { numeric: true }));

  const needColumns: Column<(typeof needs)[number]>[] = [
    { key: "item", header: "품목", render: (n) => <span className="whitespace-nowrap">{n.product.name} <b>{n.size}</b></span> },
    { key: "demand", header: "대기 주문", align: "right", render: (n) => n.demand },
    { key: "available", header: "가용", align: "right", render: (n) => n.available },
    { key: "coming", header: "입고 예정", align: "right", render: (n) => n.coming },
    { key: "qty", header: "발주 수량", align: "right", render: (n) => <input name={`qty-${n.id}`} type="number" min={0} defaultValue={n.suggested} aria-label={`${n.product.name} ${n.size} 발주 수량`} className={numberInput} /> },
  ];
  const orderColumns: Column<(typeof orders)[number]>[] = [
    { key: "number", header: "발주번호", render: (o) => <Link href={`/admin/stock/purchases/${o.id}`} className="font-semibold text-primary-600 hover:underline whitespace-nowrap">{o.number}</Link> },
    { key: "orderedAt", header: "발주일", render: (o) => day(o.orderedAt) },
    { key: "progress", header: "입고", align: "right", render: (o) => `${o.items.reduce((s, i) => s + i.receivedQuantity, 0)} / ${o.items.reduce((s, i) => s + i.quantity, 0)}개` },
    { key: "status", header: "상태", render: (o) => o.status === "RECEIVED"
      ? <Badge size="small" variant="success">입고 완료</Badge>
      : o.items.some((i) => i.receivedQuantity > 0) ? <Badge size="small" variant="info">일부 입고</Badge> : <Badge size="small" variant="warning">입고 대기</Badge> },
  ];

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">발주·입고</h1>
        <p className="mt-1 text-13 text-gray-500">재고가 없어 대기 중인 주문을 채울 만큼 발주합니다. 입고하면 대기 주문에 먼저 들어온 순서대로 자동 배정됩니다.</p>
      </header>
      <section className="grid gap-4 mt-7 lg:grid-cols-2 items-start">
        <div>
          {needs.length === 0 ? (
            <div className="p-5 bg-white border border-gray-200 rounded-xl">
              <h2 className="text-16 font-semibold text-gray-900">발주 필요</h2>
              <p className="mt-3 text-13 text-gray-500">재고가 없어 대기 중인 주문이 없습니다.</p>
            </div>
          ) : (
            <ApiForm url="/api/purchases" title="발주 필요" submitLabel="발주서 만들기" redirectTo="/admin/stock/purchases">
              <p className="text-12 text-gray-500">발주 수량 = 대기 주문 − 가용 − 입고 예정. 필요하면 고쳐서 발주하세요.</p>
              <Table columns={needColumns} data={needs} getRowKey={(n) => n.id} />
            </ApiForm>
          )}
        </div>
        <div>
          <h2 className="mb-3 text-16 font-semibold text-gray-900">발주 내역</h2>
          <Table columns={orderColumns} data={orders} getRowKey={(o) => o.id} emptyMessage="발주 내역이 없습니다." />
        </div>
      </section>
    </>
  );
}
