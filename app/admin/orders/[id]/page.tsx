import { logStaffView } from "@/lib/admin-api";
import { sharedPurchaseTargets, supportPolicy } from "@/lib/support-policy";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { WorkStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { byProduct, bySize, itemState, itemStateVariant, ORDER_TAB_COOKIE, orderStatusLabel, paymentStateLabel, paymentVariant, RESERVED_STATUSES, seasonLabel, statusVariant, uniformSeasons, workStatusLabel, workVariant } from "@/lib/presentation";
import { OrderTabs } from "@/components/order-tabs";
import { BackLink } from "@/components/back-link";
import { Badge, GenderBadge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { ApiButton } from "@/components/api-form";
import { OrderActions } from "@/components/order-actions";
import { WorkControl } from "@/components/work-control";
import { OrderItemsEditor } from "@/components/order-items-editor";
import { EditLockProvider } from "@/components/edit-lock";
import { EDITABLE_STATUSES, OPEN_STATUSES, altered, paymentSummary, readyToHand, remainingSupport, settled, visibleTo } from "@/lib/orders";
import { recommendedSku } from "@/lib/size-chart";
import { AutoRefresh } from "@/components/auto-refresh";
import { PaymentPanel } from "@/components/payment-panel";
import { OrderSlip, slipInclude } from "@/components/order-slip";
import { FulfillmentControl } from "@/components/fulfillment-control";

export const dynamic = "force-dynamic";

const busy = (s: WorkStatus) => s === "PENDING" || s === "IN_PROGRESS";
const day = (d: Date | null) => (d ? d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : null);

export default async function AdminOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  await logStaffView(`/admin/orders/${id}`, await searchParams);
  const order = await prisma.order.findUnique({
    where: { id },
    include: { ...slipInclude, receipts: true, payments: { orderBy: { paidAt: "asc" }, include: { user: { select: { name: true } } } } },
  });
  if (!order) notFound();
  order.items.sort((a, b) => byProduct(a.sku.product, b.sku.product));
  // 수령 완료·취소 전에는 품목을 더하고, 받아가지 않았고 수선이 들어가지 않은 줄은 고치거나 뺄 수 있다(각 API와 같은 기준)
  const editable = EDITABLE_STATUSES.includes(order.status);
  const skusByProduct = new Map<string, { id: string; size: string }[]>();
  const sellable = editable ? (await prisma.schoolProduct.findMany({ where: { schoolId: order.student.schoolId }, select: { productId: true, price: true, gender: true, supportedQty: true, nameTagRequired: true, school: { select: { nameTagsEnabled: true } }, exchangesTo: { select: { toProductId: true } }, product: { select: { id: true, name: true, category: true, itemType: true, skus: { select: { id: true, size: true } }, pattern: { select: { part: true, season: true, sizes: { orderBy: { sortOrder: "asc" } } } } } } } })).sort((a, b) => byProduct(a.product, b.product)) : [];
  for (const sp of sellable) skusByProduct.set(sp.product.id, sp.product.skus.toSorted((a, b) => bySize(a.size, b.size)));
  // 이미 들어간 줄(교체 수령 등 카드에 안 보이는 품목 포함)도 사이즈를 바꿀 수 있게 목록을 채운다
  const missing = editable ? order.items.map((i) => i.sku.productId).filter((pid) => !skusByProduct.has(pid)) : [];
  if (missing.length) for (const s of await prisma.sku.findMany({ where: { productId: { in: missing } }, select: { id: true, size: true, productId: true } }))
    skusByProduct.set(s.productId, [...(skusByProduct.get(s.productId) ?? []), s].sort((a, b) => bySize(a.size, b.size)));
  // 품목 추가 칩: 학생 키·몸무게로 추천 사이즈를 먼저 고르고, 남은 나라 지원 수량을 보여준다
  const policy = supportPolicy(sellable);
  const supportLeft = editable ? await remainingSupport(prisma, order.studentId, policy) : new Map<string, number>();
  const visibleIds = new Set(sellable.filter((sp) => visibleTo(sp.gender, order.student.gender)).map((sp) => sp.productId));
  const purchaseTargets = sharedPurchaseTargets(sellable, visibleIds);
  const addable = sellable.filter((sp) => visibleIds.has(sp.productId) || purchaseTargets.has(sp.productId)).map((sp) => ({ id: sp.product.id, name: sp.product.name, season: sp.product.pattern.season, price: sp.price, skus: skusByProduct.get(sp.product.id) ?? [],
    recommendedSkuId: recommendedSku(sp.product.skus, sp.product.pattern.sizes, order.student.heightCm, order.student.weightKg), supportLeft: supportLeft.get(policy.keyFor(sp.product.id)) ?? 0 }));

  // 담당별 탭: 시착 / 카운터(결제) / 재고 확인 / 수선·명찰 / 준비·수령(품목 수정 포함). 탭 이름 옆 숫자는 그 담당이 처리할 일.
  const workEditable = OPEN_STATUSES.includes(order.status);
  const stockEditable = (RESERVED_STATUSES as readonly string[]).includes(order.status);
  const pay = paymentSummary(order);
  const payment = pay.state;
  const open = order.items.filter((i) => i.receivedQty < i.quantity);
  const workItems = order.items.filter((i) => i.alteration !== "NOT_REQUIRED" || i.nameTag !== "NOT_REQUIRED");
  const tabs = [
    { key: "fitting", label: "시착", count: null },
    { key: "counter", label: "결제", count: payment === "AWAITING" || payment === "REFUND" ? paymentStateLabel[payment] : null },
    { key: "stock", label: "재고 확인", count: stockEditable ? open.filter((i) => i.stock !== "IN_STOCK").length : null },
    { key: "work", label: "수선·명찰", count: workEditable ? open.filter((i) => busy(i.alteration) || busy(i.nameTag)).length : null },
    { key: "prep", label: "준비·수령", count: workEditable ? `${order.items.filter((i) => i.preparedQty >= i.quantity).length}/${order.items.length}` : null },
  ];
  const wanted = (await searchParams).tab ?? (await cookies()).get(ORDER_TAB_COOKIE)?.value;
  const tab = tabs.find((t) => t.key === wanted)?.key ?? "counter";
  // 시착: 학생 키·몸무게로 고른 추천 사이즈와 주문 사이즈를 나란히 보여 준다(사이즈 변경은 준비 담당이 품목 수정으로)
  const fitProducts = await prisma.product.findMany({ where: { id: { in: order.items.map((i) => i.sku.productId) } },
    select: { id: true, skus: { select: { id: true, size: true } }, pattern: { select: { sizes: { orderBy: { sortOrder: "asc" } } } } } });
  const recommendedSize = new Map(fitProducts.map((p) => { const id = recommendedSku(p.skus, p.pattern.sizes, order.student.heightCm, order.student.weightKg); return [p.id, p.skus.find((s) => s.id === id)?.size]; }));

  type Item = (typeof order.items)[number];
  const lock = (i: Item) => (i.receivedQty > 0 ? "수령 완료 · 교환·환불 불가" : altered(i) ? "수선 진행 · 교환·환불 불가" : null);
  const itemCell = (i: Item) => (
    <span className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b> × {i.quantity}
      {i.alterationNote && <small className="block text-11 text-gray-500 whitespace-normal">수선: {i.alterationNote}</small>}</span>
  );
  const stateBadge = (i: Item) => { const s = itemState(order.status, i); return s ? <Badge size="small" variant={itemStateVariant(s)}>{s}</Badge> : <span className="text-12 text-gray-400">-</span>; };

  // 재고 확인: 매장에 있으면 재고 있음, 없으면 예약(입고 대기 — 예약 현황의 발주 수량). 입고되면 '입고'로 다시 재고 있음.
  const stockCell = (i: Item) => {
    if (!stockEditable || i.receivedQty > 0 || i.preparedQty >= i.quantity) return null;
    const url = `/api/order-items/${i.id}/stock`;
    return (
      <div className="flex items-center gap-2 whitespace-nowrap">
        {i.stock !== "IN_STOCK" && <ApiButton url={url} body={{ stock: "IN_STOCK" }} label={i.stock === "RESERVED" ? "입고됨" : "재고 있음"} />}
        {i.stock !== "RESERVED" && <ApiButton url={url} body={{ stock: "RESERVED" }} label="없음 · 예약" variant="muted" />}
      </div>
    );
  };
  const attachableProducts = new Set(sellable.filter((product) => product.school.nameTagsEnabled && product.nameTagRequired).map((product) => product.productId));
  const work = (i: Item, type: "alteration" | "nameTag") => {
    const status = type === "alteration" ? i.alteration : i.nameTag;
    if (workEditable && i.receivedQty === 0) return <WorkControl id={i.id} type={type} status={status} note={type === "alteration" ? i.alterationNote : undefined} nameTagAttachmentQty={i.nameTagAttachmentQty} nameTagRequestQty={attachableProducts.has(i.sku.productId) ? i.quantity : 0} label={`${order.student.name} ${i.sku.product.name}`} />;
    return status === "NOT_REQUIRED" ? <span className="text-12 text-gray-400">없음</span> : <Badge size="small" variant={workVariant[status]}>{workStatusLabel[status]}{type === "nameTag" && i.nameTagAttachmentQty > 0 && ` · ${i.nameTagAttachmentQty}벌`}</Badge>;
  };
  // 준비: 수선·명찰이 끝나고 매장에 있는(예약 아님) 품목만. 준비된 품목은 결제가 끝났으면 먼저 넘겨줄 수 있다.
  const prep = (i: Item) => {
    if (i.receivedQty >= i.quantity || !workEditable) return null;
    if (i.preparedQty >= i.quantity) return <ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: false }} label="준비 취소" variant="muted" />;
    if (busy(i.alteration) || busy(i.nameTag)) return <span className="text-12 text-gray-500">수선·명찰 끝나면 준비</span>;
    if (i.stock === "RESERVED") return <span className="text-12 text-gray-500">입고되면 준비</span>;
    return <ApiButton url={`/api/order-items/${i.id}/prepare`} body={{ prepared: true }} label="준비 완료" lockable />;
  };
  const fitSize = (i: Item) => {
    const rec = recommendedSize.get(i.sku.productId);
    return <span className="whitespace-nowrap"><b>{i.sku.size}</b>{rec && rec !== i.sku.size && <small className="ml-2 text-12 text-yellow-700">추천 {rec}</small>}</span>;
  };
  const columns: Record<string, Column<Item>[]> = {
    fitting: [{ key: "item", header: "품목", render: (i) => <span className="whitespace-nowrap">{i.sku.product.name} × {i.quantity}</span> }, { key: "size", header: "주문 사이즈", render: fitSize }, { key: "alteration", header: "수선", render: (i) => work(i, "alteration") }],
    stock: [{ key: "item", header: "품목", render: itemCell }, { key: "state", header: "상태", render: stateBadge }, { key: "stock", header: "재고 확인", render: stockCell }],
    work: [{ key: "item", header: "품목", render: itemCell }, { key: "alteration", header: "수선", render: (i) => work(i, "alteration") }, { key: "nameTag", header: "명찰", render: (i) => work(i, "nameTag") }],
    prep: [{ key: "item", header: "품목", render: itemCell }, { key: "state", header: "상태", render: stateBadge }, { key: "prepare", header: "준비", render: prep },
      // 수령 방법은 어드민이 정한다(학생은 고르지 않음). 택배로 바꿀 때 주소를 받는다.
      { key: "fulfillment", header: "수령 방법", render: (i) => <FulfillmentControl id={i.id} fulfillment={i.fulfillment} editable={editable && i.receivedQty === 0} /> }],
  };

  const seasonalTables = (cols: Column<Item>[], items: Item[], emptyMessage?: string) => {
    if (items.length === 0) return <Table columns={cols} data={items} emptyMessage={emptyMessage} />;
    return uniformSeasons.map((season) => {
      const seasonalItems = items.filter((item) => item.sku.product.pattern.season === season);
      if (!seasonalItems.length) return null;
      return (
        <section key={season} aria-label={seasonLabel[season]} className="space-y-2">
          <h2 className="text-14 font-semibold text-gray-900">{seasonLabel[season]}</h2>
          <Table columns={cols} data={seasonalItems} getRowKey={(item) => item.id} />
        </section>
      );
    });
  };

  const editorLines = order.items.map((i) => ({ id: i.id, name: i.sku.product.name, season: i.sku.product.pattern.season, skuId: i.skuId, quantity: i.quantity, unitPrice: i.unitPrice,
    skus: skusByProduct.get(i.sku.productId) ?? [{ id: i.skuId, size: i.sku.size }], lock: lock(i) }));
  const receipts = order.receipts.length > 0 && <p className="mt-3 text-12 text-gray-500">수령인: {order.receipts.map((r) => `${r.receiverName} (${day(r.createdAt)})`).join(", ")}</p>;
  const timeline = [["주문", day(order.createdAt)], ["승인", day(order.approvedAt)], ["수령 가능", day(order.readyAt)], ["수령", day(order.receivedAt)]].filter(([, v]) => v);

  return (
    <EditLockProvider>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-20 sm:text-24 font-bold text-gray-900">
            <BackLink href="/admin/orders" label="주문 목록" />
            {order.orderNumber} <Badge variant={statusVariant(order.status)}>{orderStatusLabel[order.status]}</Badge> <Badge variant={paymentVariant[payment]}>{paymentStateLabel[payment]}</Badge>
          </h1>
          <p className="mt-1 text-13 text-gray-500">
            {order.student.name} · <Link href={`/admin/orders?school=${order.student.school.id}`} className="hover:underline">{order.student.school.name}</Link>
          </p>
          <p className="mt-1 text-12 text-gray-400">{timeline.map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-3">
          {order.status === "PENDING_APPROVAL" && <OrderActions id={order.id} status={order.status} />}
        </div>
      </header>

      {payment === "AWAITING" && (tab === "counter" || tab === "prep") && <AutoRefresh />}
      <OrderTabs tabs={tabs} active={tab} />

      <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)] xl:items-start">
        {/* 좁은 화면에서는 담당 일(탭 내용)을 먼저, 주문서를 아래에 */}
        <div className="order-last xl:order-first"><OrderSlip order={order} staff /></div>
        <div className="space-y-4">
          {tab === "fitting" && <>
            <div className="flex flex-wrap gap-x-6 gap-y-1 p-3 bg-white border border-gray-200 rounded-xl text-14">
              <span>성별 <GenderBadge gender={order.student.gender} /></span>
              <span>키 <b>{order.student.heightCm ?? "-"}cm</b></span>
              <span>몸무게 <b>{order.student.weightKg ?? "-"}kg</b></span>
            </div>
            <p className="text-13 text-gray-600">입어 보고 기장이 맞지 않으면 <b>수선 요청</b>을 눌러 길이를 적어주세요. 사이즈를 바꿔야 하면 준비 담당에게 알려주세요(준비·수령 탭의 품목 수정).</p>
            {seasonalTables(columns.fitting, order.items)}
          </>}
          {tab === "counter" && <>
            <PaymentPanel orderId={order.id} {...pay} revertable={order.status !== "RECEIVED"}
              entries={order.payments.map((p) => ({ id: p.id, amount: p.amount, method: p.method, note: p.note, paidAt: p.paidAt.toISOString(), by: p.user?.name ?? null }))} />
          </>}
          {tab === "stock" && <>
            <p className="text-13 text-gray-600">매장에 있으면 <b>재고 있음</b>, 없으면 <b>없음 · 예약</b>(발주 필요). 예약 품목이 들어오면 <b>입고됨</b>.</p>
            {seasonalTables(columns.stock, order.items)}
          </>}
          {tab === "work" && seasonalTables(columns.work, workItems, "수선 또는 명찰 작업이 등록된 품목이 없습니다.")}
          {tab === "prep" && <>
            <OrderItemsEditor orderId={order.id} lines={editorLines} products={addable} editable={editable} />
            {order.status !== "PENDING_APPROVAL" && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white border border-gray-200 rounded-xl">
                <span className="text-13 text-gray-600">{payment === "REFUND" ? `넘겨줄 수 있어요. 카운터에서 ${(-pay.balance).toLocaleString("ko-KR")}원 환불을 기록해야 해요.` : payment === "NONE" ? "0원 주문이라 결제 단계가 없어요. 준비된 품목부터 넘겨줄 수 있어요." : settled(payment) ? "결제가 끝났어요. 준비된 품목부터 넘겨줄 수 있어요." : "학부모가 결제 완료를 확인하면 품목을 넘겨줄 수 있어요."}</span>
                <OrderActions id={order.id} status={order.status} handover={order.items.filter(readyToHand).length} payment={payment} />
              </div>
            )}
            {editable && order.items.some((i) => i.receivedQty === 0) && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <span className="mr-auto text-13 text-gray-600">수령 방법 일괄 변경 <small className="text-gray-400">(받아가지 않은 품목만)</small></span>
                <ApiButton url={`/api/orders/${order.id}/fulfillment`} body={{ fulfillment: "PICKUP" }} label="일괄 매장 수령" variant="muted" lockable />
                <ApiButton url={`/api/orders/${order.id}/fulfillment`} body={{ fulfillment: "DELIVERY" }} label="일괄 택배" lockable />
              </div>
            )}
            {seasonalTables(columns.prep, order.items)}
            {receipts}
          </>}
        </div>
      </section>
    </EditLockProvider>
  );
}
