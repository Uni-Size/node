import { logStaffView } from "@/lib/admin-api";
import { sharedPurchaseTargets, supportPolicy } from "@/lib/support-policy";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { WorkStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { byProduct, bySize, itemState, itemStateVariant, ORDER_TAB_COOKIE, prepared, orderStatusLabel, paymentStateLabel, paymentVariant, RESERVED_STATUSES, seasonLabel, statusVariant, uniformSeasons, workStatusLabel, workVariant } from "@/lib/presentation";
import { OrderTabs } from "@/components/order-tabs";
import { BackLink } from "@/components/back-link";
import { Badge, GenderBadge, SeasonBadge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { ApiButton } from "@/components/api-form";
import { OrderActions } from "@/components/order-actions";
import { ReceiveItemButton } from "@/components/receive-item-button";
import { WorkControl } from "@/components/work-control";
import { OrderItemsEditor } from "@/components/order-items-editor";
import { EditLockProvider } from "@/components/edit-lock";
import { EDITABLE_STATUSES, OPEN_STATUSES, altered, paymentSummary, readyToHand, remainingSupport, settled, visibleTo } from "@/lib/orders";
import { recommendedSku } from "@/lib/size-chart";
import { describeLog } from "@/lib/order-history";
import { AutoRefresh } from "@/components/auto-refresh";
import { PaymentPanel } from "@/components/payment-panel";
import { OrderSlip, slipInclude } from "@/components/order-slip";
import { FulfillmentControl } from "@/components/fulfillment-control";
import { ReceiveStockButton, StockControl } from "@/components/stock-control";

export const dynamic = "force-dynamic";

const busy = (s: WorkStatus) => s === "PENDING" || s === "IN_PROGRESS";
const day = (d: Date | null) => (d ? d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : null);

export default async function AdminOrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  await logStaffView(`/admin/orders/${id}`, await searchParams);
  const order = await prisma.order.findUnique({
    where: { id },
    include: { ...slipInclude, payments: { orderBy: { paidAt: "asc" }, include: { user: { select: { name: true } } } } },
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
  // 수선·명찰 탭: 옷본에 수선 항목이 있거나 명찰을 달 수 있거나 이미 작업이 걸린 품목. 요청은 이 탭에서 한다.
  const alterable = new Set((await prisma.product.findMany({ where: { id: { in: order.items.map((i) => i.sku.productId) }, pattern: { alterations: { some: {} } } }, select: { id: true } })).map((p) => p.id));
  const attachableProducts = new Set(sellable.filter((product) => product.school.nameTagsEnabled && product.nameTagRequired).map((product) => product.productId));
  const workItems = order.items.filter((i) => alterable.has(i.sku.productId) || attachableProducts.has(i.sku.productId) || i.alteration !== "NOT_REQUIRED" || i.nameTag !== "NOT_REQUIRED");
  const tabs = [
    { key: "fitting", label: "시착", count: null },
    { key: "counter", label: "결제", count: payment === "AWAITING" || payment === "REFUND" ? paymentStateLabel[payment] : null },
    { key: "stock", label: "재고 확인", count: stockEditable ? open.filter((i) => i.stock === "UNCHECKED").length : null }, // 꼭 골라야 하는(확인 전) 품목 수
    { key: "work", label: "수선·명찰", count: workEditable ? open.filter((i) => busy(i.nameTag)).length : null },
    { key: "prep", label: "준비·수령", count: workEditable ? `${order.items.filter(prepared).length}/${order.items.length}` : null },
  ];
  const wanted = (await searchParams).tab ?? (await cookies()).get(ORDER_TAB_COOKIE)?.value;
  const tab = tabs.find((t) => t.key === wanted)?.key ?? "counter";

  type Item = (typeof order.items)[number];
  const lock = (i: Item) => (i.receivedQty > 0 ? "수령 완료 · 교환·환불 불가" : altered(i) ? "수선 진행 · 교환·환불 불가" : null);
  const itemCell = (i: Item) => (
    <span className="whitespace-nowrap">{i.sku.product.name} <b>{i.sku.size}</b> × {i.quantity}
      {i.alterationNote && <small className="block text-11 text-gray-500 whitespace-normal">수선: {i.alterationNote}</small>}</span>
  );
  const stateBadge = (i: Item) => { const s = itemState(order.status, i); return s ? <Badge size="small" variant={itemStateVariant(s)}>{s}</Badge> : <span className="text-12 text-gray-400">-</span>; };

  // 재고 확인: 있음 / 예약 토글, 예약이면 입고(들어오면 재고 있음). 하복은 주문할 때 예약으로 걸린다.
  // 준비 완료된 품목도 받아가기 전에는 예약으로 되돌릴 수 있게 계속 보인다
  const stockOpen = (i: Item) => stockEditable && i.receivedQty === 0;
  const stockCell = (i: Item) => (stockOpen(i) ? <StockControl id={i.id} stock={i.stock} /> : null);
  const arrivalCell = (i: Item) => (stockOpen(i) ? <ReceiveStockButton id={i.id} stock={i.stock} /> : null);
  const work = (i: Item, type: "alteration" | "nameTag") => {
    const status = type === "alteration" ? i.alteration : i.nameTag;
    // 수선은 기록만 보여 준다(상태를 바꾸지 않고, 준비·수령을 막지 않는다)
    if (type === "alteration") return i.alterationNote ? <span className="text-12 text-gray-700">{i.alterationNote}</span> : <span className="text-12 text-gray-400">-</span>;
    if (workEditable && i.receivedQty === 0) return <WorkControl id={i.id} type={type} status={status} nameTagAttachmentQty={i.nameTagAttachmentQty} nameTagRequestQty={attachableProducts.has(i.sku.productId) ? i.quantity : 0} label={`${order.student.name} ${i.sku.product.name}`} />;
    return status === "NOT_REQUIRED" ? <span className="text-12 text-gray-400">없음</span> : <Badge size="small" variant={workVariant[status]}>{workStatusLabel[status]}{type === "nameTag" && i.nameTagAttachmentQty > 0 && ` · ${i.nameTagAttachmentQty}벌`}</Badge>;
  };
  // 수령은 품목 단위. 누가 언제 받았는지는 수령 감사 로그(품목 id·수령인)에서 찾는다. 품목이 없는 예전 기록은 '수령 완료'만.
  const receiptLogs = await prisma.auditLog.findMany({ where: { entityType: "Order", entityId: order.id, action: { in: ["ORDER_RECEIVED", "ORDER_PARTIALLY_RECEIVED"] } }, orderBy: { createdAt: "asc" }, select: { metadata: true, createdAt: true } });
  const receivedBy = new Map<string, string>();
  for (const log of receiptLogs) {
    const m = (log.metadata ?? {}) as { itemIds?: string[]; receiverName?: string; customerConfirmed?: boolean };
    for (const itemId of m.itemIds ?? []) receivedBy.set(itemId, `${m.receiverName ?? (m.customerConfirmed ? "고객 확인" : "-")} · ${day(log.createdAt)}`);
  }
  // 수령이 막힌 이유: 재고(확인 전·예약) → 명찰 순으로 모두 보여 준다. 다 풀렸는데 결제 전이면 버튼을 끄고 '결제 필요'.
  const holdReasons = (i: Item) => [
    i.stock === "UNCHECKED" && "재고 확인 필요", i.stock === "RESERVED" && "입고 대기",
    i.nameTag === "PENDING" && "명찰 대기", i.nameTag === "IN_PROGRESS" && "명찰 작업 중",
  ].filter(Boolean).join(" · ");
  const receiveCell = (i: Item) => {
    // 실수로 누른 수령은 되돌릴 수 있다(다시 수령 버튼이 나온다)
    if (i.receivedQty >= i.quantity) return (
      <div className="flex items-center gap-2 whitespace-nowrap">
        <span className="text-12 text-gray-600">{receivedBy.get(i.id) ?? "수령 완료"}</span>
        <ApiButton url={`/api/order-items/${i.id}/unreceive`} label="수령 취소" variant="muted" />
      </div>
    );
    if (!workEditable) return <span className="text-12 text-gray-400">-</span>;
    if (!readyToHand(i)) return <span className="text-12 text-gray-500 whitespace-nowrap">{holdReasons(i)}</span>;
    return <ReceiveItemButton orderId={order.id} itemId={i.id} blocked={settled(payment) ? undefined : "결제 필요"} />;
  };
  const columns: Record<string, Column<Item>[]> = {
    // 상태 배지 글자 길이가 바뀌어도 칸이 흔들리지 않게 너비를 고정한다(품목 칸이 나머지를 쓴다)
    stock: [{ key: "item", header: "품목", render: itemCell }, { key: "season", header: "계절", width: "72px", render: (i) => <SeasonBadge season={i.sku.product.pattern.season} /> },
      { key: "state", header: "상태", width: "152px", render: stateBadge }, { key: "stock", header: "재고 확인", width: "132px", render: stockCell }, { key: "arrival", header: "입고", width: "88px", render: arrivalCell }],
    work: [{ key: "item", header: "품목", render: itemCell }, { key: "alteration", header: "수선", render: (i) => work(i, "alteration") }, { key: "nameTag", header: "명찰", render: (i) => work(i, "nameTag") }],
    // 동복·하복 표가 따로 그려져도 수령 버튼이 같은 줄에 서도록 너비를 고정한다(품목 칸이 나머지를 쓴다)
    prep: [{ key: "item", header: "품목", render: itemCell }, { key: "state", header: "상태", width: "152px", render: stateBadge }, { key: "receive", header: "수령", width: "220px", render: receiveCell },
      // 수령 방법은 어드민이 정한다(학생은 고르지 않음). 택배로 바꿀 때 주소를 받는다.
      { key: "fulfillment", header: "수령 방법", width: "176px", render: (i) => <FulfillmentControl id={i.id} fulfillment={i.fulfillment} editable={editable && i.receivedQty === 0} /> }],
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
  // 변경 이력: 주문과 (지금 남아 있는) 품목에 걸린 감사 로그, 최신순.
  // ponytail: 품목 수정으로 지워진 줄의 품목 로그는 빠진다(로그에 주문 id가 없음). 필요하면 품목 로그에 orderId를 남길 것.
  const itemName = new Map(order.items.map((i) => [i.id, `${i.sku.product.name} ${i.sku.size}`]));
  const history = await prisma.auditLog.findMany({
    where: { OR: [{ entityType: "Order", entityId: order.id }, { entityType: "OrderItem", entityId: { in: [...itemName.keys()] } }] },
    orderBy: { createdAt: "desc" }, take: 200, select: { id: true, action: true, entityType: true, entityId: true, metadata: true, createdAt: true, user: { select: { name: true } } },
  });
  const timeline = [["주문", day(order.createdAt)], ["승인", day(order.approvedAt)], ["수령 가능", day(order.readyAt)], ["수령", day(order.receivedAt)]].filter(([, v]) => v);

  return (
    <EditLockProvider>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-20 sm:text-24 font-bold text-gray-900">
            <BackLink href="/admin/orders" label="뒤로" back />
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
            <p className="text-13 text-gray-600">입어 보고 사이즈를 바꾸거나 품목을 더하려면 <b>품목 수정</b>을 눌러주세요.</p>
            <OrderItemsEditor orderId={order.id} lines={editorLines} products={addable} editable={editable} />
          </>}
          {tab === "counter" && <>
            <PaymentPanel orderId={order.id} {...pay} revertable={order.status !== "RECEIVED"}
              entries={order.payments.map((p) => ({ id: p.id, amount: p.amount, method: p.method, note: p.note, paidAt: p.paidAt.toISOString(), by: p.user?.name ?? null }))} />
          </>}
          {tab === "stock" && <>
            <p className="text-13 text-gray-600">하복은 주문할 때 모두 <b>예약</b>으로 걸려요. 동복은 매장에 있으면 <b>있음</b>, 없으면 <b>예약</b>(발주 필요)을 꼭 골라주세요. <b>있음</b>·<b>입고</b>면 바로 준비 완료예요(명찰이 남았으면 끝나는 대로).</p>
            {seasonalTables(columns.stock, order.items)}
          </>}
          {tab === "work" && seasonalTables(columns.work, workItems, "수선하거나 명찰을 달 수 있는 품목이 없습니다.")}
          {tab === "prep" && <>
            {/* 넘겨줄 때 사이즈를 바꾸거나 품목을 더할 수 있게 시착 탭과 같은 품목 수정을 둔다 */}
            <OrderItemsEditor orderId={order.id} lines={editorLines} products={addable} editable={editable} />
            {order.status !== "PENDING_APPROVAL" && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white border border-gray-200 rounded-xl">
                <span className="text-13 text-gray-600">{payment === "REFUND" ? `넘겨줄 수 있어요. 카운터에서 ${(-pay.balance).toLocaleString("ko-KR")}원 환불을 기록해야 해요.` : payment === "NONE" ? "0원 주문이라 결제 단계가 없어요. 준비된 품목마다 수령을 눌러 넘겨주세요." : settled(payment) ? "결제가 끝났어요. 준비된 품목마다 수령을 눌러 넘겨주세요." : "결제 탭에서 결제 완료 처리를 하면(또는 학부모가 확인하면) 품목을 넘겨줄 수 있어요."}</span>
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
          </>}
          <details className="rounded-xl border border-gray-200 bg-white">
            <summary className="cursor-pointer px-4 py-3 text-14 font-semibold text-gray-900">변경 이력 <span className="text-12 font-normal text-gray-500">{history.length}건</span></summary>
            {history.length === 0 ? <p className="px-4 pb-4 text-13 text-gray-500">기록이 없습니다.</p> : (
              <ol className="divide-y divide-gray-100 border-t border-gray-100">
                {history.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-13">
                    <span className="w-24 shrink-0 text-12 text-gray-500 tabular-nums">{day(h.createdAt)}</span>
                    <span className="flex-1 text-gray-900">{h.entityType === "OrderItem" && <b className="mr-1 font-medium">{itemName.get(h.entityId)}</b>}{describeLog(h.action, h.metadata, (id) => itemName.get(id))}</span>
                    <span className="text-12 text-gray-500">{h.user?.name ?? "-"}</span>
                  </li>
                ))}
              </ol>
            )}
          </details>
        </div>
      </section>
    </EditLockProvider>
  );
}
