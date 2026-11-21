import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { buttonClass } from "@/components/ui/Button";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";

export const dynamic = "force-dynamic";

export default async function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: { items: { include: { sku: { include: { product: { select: { name: true } } } } }, orderBy: { id: "asc" } } },
  });
  if (!po) notFound();
  const open = po.status === "ORDERED";
  const nothingReceived = po.items.every((i) => i.receivedQuantity === 0);

  const columns: Column<(typeof po.items)[number]>[] = [
    { key: "item", header: "품목", render: (i) => <span className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b></span> },
    { key: "quantity", header: "발주", align: "right", render: (i) => i.quantity },
    { key: "received", header: "입고", align: "right", render: (i) => i.receivedQuantity },
    { key: "left", header: "남음", align: "right", render: (i) => i.quantity - i.receivedQuantity },
    ...(open ? [{
      key: "qty", header: "이번 입고", align: "right" as const, render: (i: (typeof po.items)[number]) => i.quantity > i.receivedQuantity
        ? <input name={`qty-${i.id}`} type="number" min={0} max={i.quantity - i.receivedQuantity} defaultValue={i.quantity - i.receivedQuantity} aria-label={`${i.sku.product.name} ${i.sku.size} 입고 수량`} className="w-20 h-8 px-2 text-right text-13 border border-gray-200 rounded-md focus:outline-none focus:border-gray-400" />
        : <span className="text-12 text-gray-400">완료</span>,
    }] : []),
  ];

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">{po.number}</h1>
          <p className="mt-1 text-13 text-gray-500">
            발주 {po.orderedAt?.toLocaleDateString("ko-KR") ?? "-"}{po.receivedAt && ` · 입고 완료 ${po.receivedAt.toLocaleDateString("ko-KR")}`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {open && nothingReceived && <DeleteButton url={`/api/purchases/${po.id}`} confirmText={`${po.number} 발주를 취소할까요?`} redirectTo="/admin/stock/purchases" label="발주 취소" />}
          <Link href="/admin/stock/purchases" className={buttonClass("outline", "small")}>발주 목록</Link>
        </div>
      </header>
      <section className="mt-7 max-w-3xl">
        {open ? (
          <ApiForm url={`/api/purchases/${po.id}/receive`} title="입고 처리" submitLabel="입고" redirectTo={`/admin/stock/purchases/${po.id}`}>
            <p className="text-12 text-gray-500">들어온 수량을 확인하고 입고하세요. 보유 재고가 늘고, 발주 대기 주문에 자동 배정됩니다.</p>
            <Table columns={columns} data={po.items} getRowKey={(i) => i.id} />
          </ApiForm>
        ) : (
          <Table columns={columns} data={po.items} getRowKey={(i) => i.id} />
        )}
      </section>
    </>
  );
}
