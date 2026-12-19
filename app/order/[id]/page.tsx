import { notFound, redirect } from "next/navigation";
import { Check, CreditCard, Package, Shirt } from "lucide-react";
import { CustomerPaymentConfirmation } from "@/components/customer-payment-confirmation";
import { CustomerPickupConfirmation } from "@/components/customer-pickup-confirmation";
import { AutoRefresh } from "@/components/auto-refresh";
import { OrderApprovalRefresh } from "@/components/order-approval-refresh";
import { OrderSlip, slipInclude } from "@/components/order-slip";
import { prisma } from "@/lib/prisma";
import { MobileShell } from "@/components/mobile-shell";
import { requireStaff } from "@/lib/auth";
import { verifiedCustomer } from "@/lib/admin-api";
import { CustomerOrderEditor } from "@/components/customer-order-editor";
import { EDITABLE_STATUSES, altered, paymentSummary, readyToHand, settled } from "@/lib/orders";
import { byProduct, bySize } from "@/lib/presentation";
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
  const [staff, customer] = await Promise.all([requireStaff(), verifiedCustomer()]);
  if (!staff && !customer) redirect("/visit");
  const order = await prisma.order.findFirst({ where: { OR: [{ id }, { orderNumber: id }] }, include: slipInclude });
  if (!order) notFound();
  const isOwner = customer?.id === order.student.userId;
  if (!staff && !isOwner) notFound();
  order.items.sort((a, b) => byProduct(a.sku.product, b.sku.product));

  // 학부모: 측정 기간에 받아가기 전 품목은 사이즈 변경(규칙은 lib/orders의 changeItem과 같다)
  const school = staff ? null : await prisma.school.findUnique({ where: { id: order.student.school.id }, select: { fittingStartsAt: true, fittingEndsAt: true, products: { select: { productId: true, product: { select: { skus: { select: { id: true, size: true } } } } } } } });
  const canEdit = !!school && EDITABLE_STATUSES.includes(order.status) && registrationOpen(school);
  let editor = null;
  if (canEdit) {
    const sizesOf = new Map(school.products.map((sp) => [sp.productId, sp.product.skus.toSorted((a, b) => bySize(a.size, b.size))]));
    // 수선이 들어간 품목은 교환·환불 불가라 교환 목록에서 뺀다
    const lines = order.items.filter((i) => i.receivedQty === 0 && !altered(i)).map((i) => ({ id: i.id, name: i.sku.product.name, skuId: i.skuId, quantity: i.quantity, skus: sizesOf.get(i.sku.productId) ?? [{ id: i.skuId, size: i.sku.size }] }));
    editor = <CustomerOrderEditor orderId={order.id} lines={lines} />;
  }

  const waitingApproval = awaitingOrderApproval(order.status);
  const isApproved = !waitingApproval && order.status !== "CANCELLED";
  const isReady = isApproved && order.items.length > 0
    && order.items.every((item) => item.receivedQty >= item.quantity || readyToHand(item));
  const done = order.status === "RECEIVED";
  const { state: pay, balance: due, paid: recordedAmount } = paymentSummary(order);
  const paid = settled(pay);
  const awaitingPay = isApproved && !done && pay === "AWAITING";
  const openPickupItems = order.items.filter((item) => item.fulfillment === "PICKUP" && item.receivedQty < item.quantity);
  const pickupItems = isApproved && !done && paid ? openPickupItems.filter(readyToHand) : [];
  const canPickUp = pickupItems.length > 0;
  const hasReservations = isApproved && !done && openPickupItems.some((item) => item.stock === "RESERVED");
  const waitingForPickup = isApproved && !done && paid && openPickupItems.some((item) => item.stock !== "RESERVED" && !readyToHand(item));
  const confirmedDate = order.approvedAt ?? order.createdAt;

  const steps: { label: string; sub: string; state: StepState; Icon: typeof Check }[] = [
    { label: "주문 확정", sub: confirmedDate.toLocaleDateString("ko-KR", { month: "long", day: "numeric" }), state: isApproved ? "done" : "active", Icon: Check },
    { label: "결제", sub: !isApproved ? "승인 후" : paid ? (pay === "NONE" ? "지원" : "완료") : awaitingPay ? `${due.toLocaleString("ko-KR")}원` : "결제 전", state: isApproved && paid ? "done" : awaitingPay ? "active" : "todo", Icon: CreditCard },
    { label: "상품 준비", sub: isReady ? "완료" : isApproved ? "진행 중" : "준비 전", state: isReady ? "done" : isApproved ? "active" : "todo", Icon: Package },
    { label: "수령 가능", sub: done ? "수령 완료" : canPickUp ? "수령 가능" : "준비 전", state: done ? "done" : canPickUp ? "active" : "todo", Icon: Shirt },
  ];

  return (
    <MobileShell backHref="/" title={<strong className="text-16 font-semibold text-gray-900">주문 현황</strong>} className="bg-gray-050">
      <section className="bg-white px-6 pt-8 pb-7">
        <p className="text-13 text-gray-500">{order.student.name} 학생 · {order.orderNumber}</p>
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

      {waitingApproval && <OrderApprovalRefresh orderId={order.id} />}
      {isApproved && !done && <AutoRefresh seconds={10} />}
      {awaitingPay && (
        <section className="mt-2.5 bg-white p-6 border-l-4 border-primary-500">
          <b className="text-16 font-bold text-gray-900">결제 카운터에서 {due.toLocaleString("ko-KR")}원을 결제해주세요.</b>
          <p className="mt-2 text-13 leading-relaxed text-gray-500 break-keep">직원에게 주문번호 <b className="text-gray-900">{order.orderNumber}</b>를 보여주고, 아래 주문서의 품목, 사이즈, 수량과 수선·명찰 내역을 함께 확인해주세요.</p>
          {isOwner
            ? <CustomerPaymentConfirmation orderId={order.id} amount={due} paid={recordedAmount} />
            : <p className="mt-4 text-13 text-gray-600">결제 완료는 주문한 학부모 계정에서 확인할 수 있어요.</p>}
        </section>
      )}
      {(canPickUp || hasReservations || waitingForPickup) && (
        <section aria-label="매장 수령 안내" className="mt-2.5 space-y-4 border-l-4 border-primary-500 bg-white p-6">
          {canPickUp && (
            <div>
              <h2 className="text-16 font-bold text-gray-900">지금 받을 수 있는 품목</h2>
              <ul className="mt-2 divide-y divide-gray-100 text-14">
                {pickupItems.map((item) => (
                  <li key={item.id} className="flex items-baseline justify-between gap-3 py-2">
                    <span>{item.sku.product.name}</span>
                    <span className="shrink-0 font-semibold">{item.sku.size} × {item.quantity - item.receivedQty}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-13 text-gray-600">직원에게 주문번호 <b>{order.orderNumber}</b>를 보여주고 위 품목을 먼저 받아가세요.</p>
              {isOwner && <CustomerPickupConfirmation orderId={order.id} items={pickupItems.map(({ id, quantity }) => ({ id, quantity }))} />}
            </div>
          )}
          {hasReservations && <p className="text-13 text-gray-700"><b>예약 품목</b>은 수령 안내 문자를 받으신 뒤 매장에 방문해주세요.</p>}
          {waitingForPickup && <p className="text-13 text-gray-700">준비 중인 품목은 잠시 기다려주세요. 받을 수 있게 되면 이 화면에 표시됩니다.</p>}
        </section>
      )}
      {!staff && (
        <section aria-label="교환·환불 안내" className="mt-2.5 bg-white p-6">
          <h2 className="text-14 font-bold text-gray-900">교환·환불 안내</h2>
          <ul className="mt-2 list-disc pl-4 space-y-1 text-13 leading-relaxed text-gray-600 break-keep">
            <li>사이즈 교환은 사이즈 측정 기간 내에 예약하신 품목에 한해 어플에서 가능합니다.</li>
            <li>품목 추가·환불은 사이즈 측정 기간 내에 매장에 방문해주세요.</li>
          </ul>
        </section>
      )}
      <section className="mt-2.5 bg-white p-4">
        <OrderSlip order={order} staff={false} />
      </section>
      {editor}

      {waitingApproval && <section className="mt-2.5 bg-white p-6">
        <p className="text-13 text-gray-500">주문이 승인되면 이 화면에 바로 표시돼요.</p>
      </section>}
    </MobileShell>
  );
}
