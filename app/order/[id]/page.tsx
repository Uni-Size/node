import { notFound, redirect } from "next/navigation";
import { Check, Clock3, CreditCard, Package, Shirt } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { OrderApprovalRefresh } from "@/components/order-approval-refresh";
import { OrderSlip, slipInclude } from "@/components/order-slip";
import { prisma } from "@/lib/prisma";
import { orderStatusLabel, statusVariant } from "@/lib/presentation";
import { MobileShell } from "@/components/mobile-shell";
import { Badge } from "@/components/ui/Badge";
import { getCurrentUser, requireStaff } from "@/lib/auth";
import { CustomerOrderEditor } from "@/components/customer-order-editor";
import { EDITABLE_STATUSES, altered, paymentSummary, remainingSupport, settled, visibleTo } from "@/lib/orders";
import { byProduct, bySize } from "@/lib/presentation";
import { sharedPurchaseTargets, supportPolicy } from "@/lib/support-policy";
import { registrationOpen } from "@/lib/school-filter";
import { awaitingOrderApproval } from "@/lib/order-approval-events";

export const dynamic = "force-dynamic";

type StepState = "done" | "active" | "todo";
const stepCircle: Record<StepState, string> = {
  done: "bg-primary-500 text-white",
  active: "bg-primary-500 text-white ring-4 ring-primary-100",
  todo: "bg-gray-100 text-gray-400",
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // 직원은 모든 주문, 학생은 자기 주문만 본다. 둘 다 로그인돼 있으면 직원으로 본다.
  const staff = await requireStaff();
  const user = staff ?? await getCurrentUser("customer");
  if (!user) redirect("/visit");
  const order = await prisma.order.findFirst({ where: { OR: [{ id }, { orderNumber: id }] }, include: slipInclude });
  if (!order) notFound();
  const isStaff = !!staff;
  if (!isStaff && order.student.userId !== user.id) notFound();
  order.items.sort((a, b) => byProduct(a.sku.product, b.sku.product));

  // 학부모: 측정 기간에 받아가기 전 품목은 사이즈 교환, 품목 추가 구입(규칙은 lib/orders의 changeItem·addItem과 같다)
  const school = isStaff ? null : await prisma.school.findUnique({ where: { id: order.student.school.id }, select: { fittingStartsAt: true, fittingEndsAt: true, products: { select: { productId: true, price: true, gender: true, supportedQty: true, exchangesTo: { select: { toProductId: true } }, product: { select: { name: true, category: true, itemType: true, skus: { select: { id: true, size: true } }, pattern: { select: { alterations: { select: { alterationTypeId: true, required: true, alterationType: { select: { name: true } } }, orderBy: { alterationType: { name: "asc" } } } } } } } }, orderBy: { product: { name: "asc" } } } } });
  const canEdit = !!school && EDITABLE_STATUSES.includes(order.status) && registrationOpen(school);
  let editor = null;
  if (canEdit) {
    const policy = supportPolicy(school.products);
    const left = await remainingSupport(prisma, order.studentId, policy);
    const sizesOf = new Map(school.products.map((sp) => [sp.productId, sp.product.skus.toSorted((a, b) => bySize(a.size, b.size))]));
    // 수선이 들어간 품목은 교환·환불 불가라 교환 목록에서 뺀다
    const lines = order.items.filter((i) => i.receivedQty === 0 && !altered(i)).map((i) => ({ id: i.id, name: i.sku.product.name, skuId: i.skuId, quantity: i.quantity, skus: sizesOf.get(i.sku.productId) ?? [{ id: i.skuId, size: i.sku.size }] }));
    const visibleIds = new Set(school.products.filter((sp) => visibleTo(sp.gender, order.student.gender)).map((sp) => sp.productId));
    const purchaseTargets = sharedPurchaseTargets(school.products, visibleIds);
    const products = school.products.filter((sp) => visibleIds.has(sp.productId) || purchaseTargets.has(sp.productId)).toSorted((a, b) => byProduct(a.product, b.product)).map((sp) => ({ id: sp.productId, name: sp.product.name, price: sp.price, supportLeft: left.get(policy.keyFor(sp.productId)) ?? 0, skus: sizesOf.get(sp.productId) ?? [], alterations: sp.product.pattern.alterations.map((a) => ({ id: a.alterationTypeId, name: a.alterationType.name, required: a.required })) }));
    editor = <CustomerOrderEditor orderId={order.id} lines={lines} products={products} />;
  }

  const waitingApproval = awaitingOrderApproval(order.status);
  const isApproved = !waitingApproval && order.status !== "CANCELLED";
  const isReady = order.status === "READY" || order.status === "PARTIALLY_RECEIVED" || order.status === "RECEIVED";
  const partial = order.status === "PARTIALLY_RECEIVED";
  const done = order.status === "RECEIVED";
  // 결제는 품목 준비와 따로: 스태프가 모든 품목 재고를 확인하면 결제 대기 → 결제 카운터 안내
  const { state: pay, balance: due } = paymentSummary(order);
  const paid = settled(pay);
  const awaitingPay = isApproved && !done && pay === "AWAITING";
  const canPickUp = isReady && paid;
  const title = order.status === "CANCELLED" ? "주문이 취소됐어요" : done ? "교복을 모두 받았어요" : awaitingPay ? "결제 카운터로 와주세요" : partial ? "일부 품목을 받았어요" : canPickUp ? "교복 수령이 가능해요" : isApproved ? "교복을 준비하고 있어요" : "주문 승인을 기다리고 있어요";
  const confirmedDate = order.approvedAt ?? order.createdAt;

  const steps: { label: string; sub: string; state: StepState; Icon: typeof Check }[] = [
    { label: "주문 확정", sub: confirmedDate.toLocaleDateString("ko-KR", { month: "long", day: "numeric" }), state: isApproved ? "done" : "active", Icon: Check },
    { label: "결제", sub: !isApproved ? "승인 후" : paid ? (pay === "NONE" ? "지원" : "완료") : awaitingPay ? `${due.toLocaleString("ko-KR")}원` : "재고 확인 중", state: isApproved && paid ? "done" : awaitingPay ? "active" : "todo", Icon: CreditCard },
    { label: "상품 준비", sub: isReady ? "완료" : isApproved ? "진행 중" : "준비 전", state: isReady ? "done" : isApproved ? "active" : "todo", Icon: Package },
    { label: "수령 가능", sub: canPickUp ? "수령 가능" : "준비 전", state: canPickUp ? "active" : "todo", Icon: Shirt },
  ];

  return (
    <MobileShell backHref="/" title={<strong className="text-16 font-semibold text-gray-900">주문 현황</strong>} className="bg-gray-050">
      <section className="bg-white px-6 pt-8 pb-7">
        <p className="text-13 text-gray-500">{order.student.name} 학생 · {order.orderNumber}</p>
        <h1 className="mt-2 mb-4 text-24 font-bold text-gray-900 break-keep">{title}</h1>
        <Badge variant={statusVariant(order.status)}>
          <Clock3 className="w-3.5 h-3.5 mr-1" />
          {orderStatusLabel[order.status]}
        </Badge>
      </section>

      <ol className="flex bg-white px-5 pb-8">
        {steps.map(({ label, sub, state, Icon }, i) => (
          <li key={label} className="relative flex-1 text-center">
            {i < steps.length - 1 && <span aria-hidden className="absolute top-4 left-[69%] w-[62%] h-0.5 bg-gray-100" />}
            <span className={`relative z-10 grid place-items-center w-8.5 h-8.5 mx-auto rounded-full ${stepCircle[state]}`}><Icon className="w-4 h-4" /></span>
            <b className="block mt-2 text-12 font-semibold text-gray-900">{label}</b>
            <small className="block mt-0.5 text-11 text-gray-500">{sub}</small>
          </li>
        ))}
      </ol>

      <section className="mt-2.5 bg-white p-4">
        <OrderSlip order={order} staff={isStaff} />
      </section>

      {waitingApproval && <OrderApprovalRefresh orderId={order.id} />}
      {isApproved && !done && <AutoRefresh seconds={10} />}
      {awaitingPay && (
        <section className="mt-2.5 bg-white p-6 border-l-4 border-primary-500">
          <b className="text-16 font-bold text-gray-900">결제 카운터에서 {due.toLocaleString("ko-KR")}원을 결제해주세요.</b>
          <p className="mt-2 text-13 leading-relaxed text-gray-500 break-keep">주문번호 <b className="text-gray-900">{order.orderNumber}</b>를 보여주세요. 결제가 끝나면 준비된 품목부터 받을 수 있어요.</p>
        </section>
      )}
      {editor}

      {order.status !== "CANCELLED" && <section className="mt-2.5 bg-white p-6">
        <b className="text-14 font-semibold text-gray-900">{partial ? "남은 품목이 준비되면 이 화면에 표시돼요." : canPickUp ? "매장에서 주문번호를 보여주세요." : "모든 품목이 준비되면 이 화면에 표시돼요."}</b>
        <p className="mt-2 text-13 leading-relaxed text-gray-500 break-keep">{waitingApproval ? "승인되면 이 화면에 바로 표시돼요." : isReady ? "수령 처리 시 수령인 확인과 서명이 기록됩니다." : "이 화면은 자동으로 새로고침돼요."}</p>
      </section>}
    </MobileShell>
  );
}
