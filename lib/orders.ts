import type { OrderStatus, Prisma, Season, StockState, WorkStatus } from "@prisma/client";
import { ApiError } from "./admin-api";
import { nameTagAttachmentTotal, nameTagBundleTotal } from "./name-tags";
import { alterationNote, badAlterationNote } from "./alteration";
import { prisma } from "./prisma";
import { prepared } from "./presentation";
import { registrationOpen } from "./school-filter";
import { notifyOrderApprovalChanged } from "./order-approval-events";
import { sharedPurchaseTargets, supportPolicy, supportProductSelect, type SupportPolicy } from "./support-policy";

// 승인 후 수령 완료 전: 품목 단위로 작업·준비·수령할 수 있는 주문 상태(일부 수령이면 남은 품목은 예약).
// 수령 가능(READY)도 포함: 준비 완료가 자동이라, 다 준비된 뒤 시착에서 수선을 요청할 수 있어야 한다(요청하면 다시 준비 중으로).
export const OPEN_STATUSES: OrderStatus[] = ["APPROVED", "PREPARING", "READY", "PARTIALLY_RECEIVED"];
// 지금 넘겨줄 수 있는 품목: 스태프가 준비 완료 + 아직 안 받음(재고 대신 스태프가 준비 여부로 판단)
export const readyToHand = (i: Parameters<typeof prepared>[0] & { receivedQty: number; quantity: number }) =>
  prepared(i) && i.receivedQty < i.quantity;

// 수선이 들어간(시작한) 품목: 교환·환불 불가 — 사이즈·수량 변경, 삭제, 결제 되돌리기, 주문 취소를 막는다.
// 수선 대기(요청만 됨)는 아직 손대지 않았으니 바꿀 수 있다. 수선은 결제 전에도 시작할 수 있다(시간 단축).
export const altered = (i: { alteration: WorkStatus; nameTag?: WorkStatus }) =>
  i.alteration === "IN_PROGRESS" || i.alteration === "DONE" || i.nameTag === "IN_PROGRESS" || i.nameTag === "DONE";

// 주문 결제(품목 준비와 따로): 결제 장부(Payment, 결제 +·환불 −)와 주문 결제 금액의 차이로 계산한다. 부분 결제는 없다.
// 결제 금액 = (수량 − 나라 지원) × 단가 + 명찰 비용(택배비는 받지 않는다), 취소한 주문은 0(낸 돈은 전부 환불할 돈).
// NONE = 낼 돈 없음, PAID = 결제 완료, REFUND = 품목을 줄이거나 빼서 돌려줄 돈이 있음(어드민에서 환불 기록),
// BEFORE = 주문 확정 전, AWAITING = 확정 후 낼 돈이 남아 있음. 재고 확인과 상품 준비는 결제와 별도로 진행한다.
export type PaymentState = "NONE" | "BEFORE" | "AWAITING" | "PAID" | "REFUND";
type PayOrder = { status: OrderStatus; nameTagBundleQty?: number; nameTagBundlePrice?: number; items: { quantity: number; supportedQty: number; unitPrice: number; nameTagAttachmentQty?: number }[]; payments: { amount: number }[] };
export function paymentSummary(order: PayOrder) {
  const total = order.status === "CANCELLED" ? 0 : order.items.reduce((sum, i) => sum + (i.quantity - i.supportedQty) * i.unitPrice + nameTagAttachmentTotal(i), nameTagBundleTotal(order));
  const paid = order.payments.reduce((sum, p) => sum + p.amount, 0);
  const balance = total - paid;
  const state: PaymentState = balance < 0 ? "REFUND" : balance === 0 ? (total === 0 ? "NONE" : "PAID") : (order.status === "DRAFT" || order.status === "PENDING_APPROVAL") ? "BEFORE" : "AWAITING";
  return { total, paid, balance, state };
}
// 수령해도 되는 결제 상태: 낼 돈이 남지 않았으면(돌려줄 돈은 수령을 막지 않는다)
export const settled = (state: PaymentState) => state === "NONE" || state === "PAID" || state === "REFUND";

// 승인 = 예약. 재고 수량은 따지지 않는다(측정 기간에는 모자라도 받아 두고 나중에 맞춘다).
// 상태 조건부 변경이라 같은 주문을 동시에 두 번 승인해도 한 번만 바뀐다.
export async function approveOrder(orderId: string, actorId?: string) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({ where: { id: orderId, status: "PENDING_APPROVAL" }, data: { status: "APPROVED", approvedAt: new Date() } });
    if (count === 0) throw new Error("승인 대기 주문만 승인할 수 있습니다.");
    await tx.auditLog.create({ data: { userId: actorId, action: "ORDER_APPROVED", entityType: "Order", entityId: orderId } });
  });
  notifyOrderApprovalChanged(orderId);
}

// 스태프가 품목을 추가·수정·삭제할 수 있는 주문 상태(수령 완료·취소 전). 줄 단위로는 받아가지 않은 줄만 고친다.
// 결제한 뒤 고쳐도 된다: 결제 금액이 바뀌면 결제 패널에 추가 결제·환불할 차액이 나온다.
export const EDITABLE_STATUSES: OrderStatus[] = ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "PARTIALLY_RECEIVED"];
export const lineLocked = (i: { receivedQty: number }) => i.receivedQty > 0;

// 주문 수정 후 나라 지원 수량을 다시 나눈다(앞 줄부터, 품목별 남은 지원 한도까지).
// 남은 한도 = 학교 지원 수량 − 이 학생의 다른 주문에서 쓴 지원분 − 이 주문의 받아간 줄 지원분.
// 받아간 줄은 지원분을 바꾸지 않는다. 결제한 줄의 지원분이 바뀌면 결제 패널 차액에 그대로 나온다.
export async function resplitSupport(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { studentId: true, student: { select: { schoolId: true } }, items: { orderBy: { id: "asc" }, select: { id: true, quantity: true, receivedQty: true, supportedQty: true, exchangedFromProductId: true, sku: { select: { productId: true } } } } } });
  const products = await tx.schoolProduct.findMany({ where: { schoolId: order.student.schoolId }, select: supportProductSelect });
  const policy = supportPolicy(products);
  const items = order.items.map((i) => ({ ...i, productId: policy.keyFor(i.exchangedFromProductId ?? i.sku.productId) }));
  const otherOrders = await remainingSupport(tx, order.studentId, policy, orderId);
  const left = subtractUsed(otherOrders, items.filter(lineLocked));
  const hasSharedSupport = (i: (typeof items)[number]) => policy.sharedKeys.has(i.productId) && i.supportedQty > 0;
  const editable = items.filter((i) => !lineLocked(i)).toSorted((a, b) => Number(hasSharedSupport(b)) - Number(hasSharedSupport(a)));
  for (const i of splitSupported(editable, left)) await tx.orderItem.update({ where: { id: i.id }, data: { supportedQty: i.supportedQty } });
}

// 품목이 들어오거나 바뀔 때의 재고 상태: 하복은 측정 기간에 매장 재고가 없어 전부 예약(입고 대기)으로 건다.
// 동복은 확인 전으로 두고, 스태프가 재고 있음·없음 · 예약 중 하나를 꼭 골라야 준비할 수 있다.
// 단, 아직 출고되지 않은 학교(품목)는 동복도 바로 예약으로 건다.
// ponytail: 미출고 학교를 이름으로 하드코딩(2026-12-25 기준). 출고되면 줄을 지우고 배포한다. 자주 바뀌면 학교 설정으로 옮길 것.
// 값: 미출고 품목인지(itemType = 품목 종류). 학교 이름은 앞부분만 맞춘다("경덕중학교"·"경덕중" 모두).
const UNSHIPPED: Record<string, (itemType: string) => boolean> = {
  경덕중: () => true, 용성중: () => true, 율량중: () => true, 세광중: () => true, 산남중: () => true, 세광고: () => true,
  가경중: (itemType) => itemType.startsWith("카라"), // 카라티만
};
export const initialStock = (season: Season, school: string, itemType: string): StockState =>
  season === "SUMMER" || Object.entries(UNSHIPPED).some(([name, unshipped]) => school.startsWith(name) && unshipped(itemType)) ? "RESERVED" : "UNCHECKED";

// 품목·재고·작업이 바뀌면 주문 상태를 맞춘다: 수령 가능인데 준비 안 된 줄이 생기면 준비 중으로,
// 승인·준비 중인데 줄이 모두 준비됐으면 수령 가능으로, 승인인데 하나라도 준비됐으면 준비 중으로, 일부 수령인데 남은 줄이 없으면 수령 완료로.
export async function syncOrderProgress(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true, items: { select: { quantity: true, receivedQty: true, stock: true, alteration: true, nameTag: true } } } });
  const allPrepared = order.items.every((i) => i.receivedQty >= i.quantity || prepared(i));
  const allReceived = order.items.every((i) => i.receivedQty >= i.quantity);
  const anyPrepared = order.items.some((i) => prepared(i));
  const next: OrderStatus | null =
    order.status === "READY" && !allPrepared ? "PREPARING"
    : (order.status === "PREPARING" || order.status === "APPROVED") && allPrepared ? "READY"
    : order.status === "APPROVED" && anyPrepared ? "PREPARING"
    : order.status === "PARTIALLY_RECEIVED" && allReceived ? "RECEIVED"
    : null;
  if (next) await tx.order.update({ where: { id: orderId }, data: { status: next, ...(next === "READY" && { readyAt: new Date() }), ...(next === "RECEIVED" && { receivedAt: new Date() }) } });
}

// 수령(출고)을 실수로 눌렀을 때 되돌린 뒤의 주문 상태: 아직 받은 품목이 남으면 일부 수령,
// 없으면 모두 준비됐을 때 수령 가능, 아니면 준비 중. items는 되돌린 뒤의 품목들.
export const statusAfterUnreceive = (items: { quantity: number; receivedQty: number; stock: StockState; alteration: WorkStatus; nameTag: WorkStatus }[]): OrderStatus =>
  items.some((i) => i.receivedQty > 0) ? "PARTIALLY_RECEIVED" : items.every(prepared) ? "READY" : "PREPARING";

// 주문 품목 한 줄 고치기(사이즈·수량, 수량 0이면 삭제) — 어드민·학부모 API가 같이 쓴다. 받아가지 않은 줄만.
// 같은 품목의 다른 사이즈로만 바꾼다. 결제한 줄도 수량을 바꾸거나 뺄 수 있다(차액은 결제 패널에서 추가 결제·환불).
// 바꾸면 그 줄은 재고를 다시 확인하고 준비해야 하고(확인 전·준비 해제), 지원 수량을 다시 나눈 뒤 주문 상태를 맞춘다.
// 수선이 들어간 줄은 교환·환불 불가.
export async function changeItem(tx: Prisma.TransactionClient, itemId: string, skuId: string, quantity: number) {
  const item = await tx.orderItem.findUnique({ where: { id: itemId }, select: { orderId: true, skuId: true, quantity: true, receivedQty: true, alteration: true, nameTag: true, nameTagAttachmentQty: true, sku: { select: { productId: true } }, order: { select: { status: true, student: { select: { school: { select: { name: true } } } }, _count: { select: { items: true } } } } } });
  if (!item) throw new ApiError(404, "주문 품목을 찾을 수 없습니다.");
  if (!EDITABLE_STATUSES.includes(item.order.status)) throw new ApiError(409, "수령 완료·취소된 주문은 고칠 수 없습니다.");
  if (item.receivedQty > 0) throw new ApiError(409, "이미 받아간 품목은 고칠 수 없습니다.");
  if (altered(item)) throw new ApiError(409, "수선이 들어간 품목은 교환·환불할 수 없습니다.");
  if (quantity === 0) {
    if (item.order._count.items === 1) throw new ApiError(400, "마지막 품목은 지울 수 없습니다. 주문을 취소해주세요.");
    await tx.orderItem.delete({ where: { id: itemId } });
  } else {
    const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { productId: true, product: { select: { itemType: true, pattern: { select: { season: true } } } } } });
    if (sku?.productId !== item.sku.productId) throw new ApiError(400, "같은 품목의 사이즈로만 바꿀 수 있습니다.");
    await tx.orderItem.update({ where: { id: itemId }, data: { skuId, quantity, stock: initialStock(sku.product.pattern.season, item.order.student.school.name, sku.product.itemType), nameTagAttachmentQty: Math.min(quantity, item.nameTagAttachmentQty) } });
  }
  await resplitSupport(tx, item.orderId);
  await syncOrderProgress(tx, item.orderId);
  return item;
}

// 주문에 품목 더하기(매장 수령) — 어드민·학부모 API가 같이 쓴다. 학교 판매 품목 중 학생 성별에 맞는 것만.
// 같은 사이즈 줄이 있으면 그 줄 수량을 늘리고(재고 다시 확인·다시 준비), 수선·수령한 줄이면 거절한다(줄이 하나뿐이어야 해서).
// 새 품목으로 결제할 차액이 생기면 카운터에서 추가 결제를 받아 기록한다.
// alterations: 학부모가 적은 수선(null이면 스태프 — 필수 수선은 내용 없이 수선 대기로 넣고 작업 칸에서 적는다).
// 학부모는 주문할 때와 같이 필수 수선은 내용을 꼭 적고, 패턴에 없는 수선은 고를 수 없다.
export async function addItem(tx: Prisma.TransactionClient, orderId: string, skuId: string, quantity: number, alterations: { id: string; note: string }[] | null) {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { status: true, student: { select: { schoolId: true, gender: true } } } });
  if (!order) throw new ApiError(404, "주문을 찾을 수 없습니다.");
  if (!EDITABLE_STATUSES.includes(order.status)) throw new ApiError(409, "수령 완료·취소된 주문에는 품목을 더할 수 없습니다.");
  const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { productId: true, product: { select: { itemType: true, pattern: { select: { season: true, alterations: { select: { alterationTypeId: true, required: true, alterationType: { select: { name: true } } }, orderBy: { alterationType: { name: "asc" } } } } } } } } });
  const sp = sku && await tx.schoolProduct.findUnique({ where: { schoolId_productId: { schoolId: order.student.schoolId, productId: sku.productId } }, select: { price: true, gender: true, nameTagRequired: true, school: { select: { name: true, nameTagsEnabled: true } } } });
  if (!sku || !sp) throw new ApiError(400, "이 학생에게 판매할 수 없는 품목입니다.");
  if (!visibleTo(sp.gender, order.student.gender)) {
    const products = await tx.schoolProduct.findMany({
      where: { schoolId: order.student.schoolId }, select: { ...supportProductSelect, gender: true },
    });
    const visibleIds = new Set(products.filter((p) => visibleTo(p.gender, order.student.gender)).map((p) => p.productId));
    if (!sharedPurchaseTargets(products, visibleIds).has(sku.productId)) {
      throw new ApiError(400, "이 학생에게 판매할 수 없는 품목입니다.");
    }
  }
  const patternAlts = sku.product.pattern.alterations;
  if (alterations) {
    if (alterations.some((c) => !patternAlts.some((a) => a.alterationTypeId === c.id))) throw new ApiError(400, "선택할 수 없는 수선이 포함되어 있습니다.");
    if (alterations.some((c) => badAlterationNote(patternAlts.find((a) => a.alterationTypeId === c.id)!.alterationType.name, c.note)) || patternAlts.some((a) => a.required && !alterations.some((c) => c.id === a.alterationTypeId))) throw new ApiError(400, "수선 내용을 적어주세요. 바지 기장은 총 길이를 인치(inch) 숫자로 적어주세요.");
  }
  const notes = alterations ? patternAlts.filter((a) => alterations.some((c) => c.id === a.alterationTypeId)).map((a) => alterationNote(a.alterationType.name, alterations.find((c) => c.id === a.alterationTypeId)!.note)) : [];
  const work = notes.length ? { alteration: "PENDING" as const, alterationNote: notes.join(", ") } : patternAlts.some((a) => a.required) ? { alteration: "PENDING" as const } : {};

  const nameTagRequired = sp.school.nameTagsEnabled && sp.nameTagRequired;
  const stock = initialStock(sku.product.pattern.season, sp.school.name, sku.product.itemType);
  const same = await tx.orderItem.findUnique({ where: { orderId_skuId_fulfillment: { orderId, skuId, fulfillment: "PICKUP" } }, select: { id: true, quantity: true, receivedQty: true, alteration: true, nameTag: true } });
  let id: string;
  if (same) {
    if (lineLocked(same) || altered(same)) throw new ApiError(409, "같은 사이즈 품목을 이미 수선했거나 받아갔습니다. 다른 사이즈로 더하거나 매장에 문의해주세요.");
    if (same.quantity + quantity > 20) throw new ApiError(400, "한 줄 수량은 20개까지입니다.");
    // ponytail: 같은 줄에 합칠 때 새로 적은 수선 내용은 버리고 기존 줄 내용을 쓴다. 줄마다 수선이 달라야 하면 수선을 줄이 아닌 벌 단위로 나눈다.
    await tx.orderItem.update({ where: { id: same.id }, data: { quantity: same.quantity + quantity, stock } });
    id = same.id;
  } else {
    id = (await tx.orderItem.create({ data: { orderId, skuId, quantity, unitPrice: sp.price, nameTagRequired, stock, ...work } })).id;
  }
  await resplitSupport(tx, orderId);
  await syncOrderProgress(tx, orderId);
  return id;
}

// 학부모가 이 주문을 고칠 수 있는지: 자기 학생 주문 + 측정 기간(학생 등록과 같은 기준, 기간 미설정이면 항상).
export async function assertCustomerCanEdit(tx: Prisma.TransactionClient, orderId: string, userId: string) {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { student: { select: { userId: true, school: { select: { fittingStartsAt: true, fittingEndsAt: true } } } } } });
  if (!order || order.student.userId !== userId) throw new ApiError(404, "주문을 찾을 수 없습니다.");
  if (!registrationOpen(order.student.school)) throw new ApiError(409, "측정 기간이 끝나 교환·추가 구입은 매장에 문의해주세요.");
}

// 학생이 이미 받은(주문한) 지원 수량을 빼고 남은 지원 수량. 취소한 주문은 세지 않는다.
// 교체 수령(치마 → 바지)은 원래 품목(치마)의 지원을 쓴 것으로 센다. excludeOrderId: 다시 나누는 중인 주문은 빼고 센다.
export async function remainingSupport(db: Prisma.TransactionClient, studentId: string, policy: SupportPolicy, excludeOrderId?: string) {
  const used = await db.orderItem.findMany({
    where: { supportedQty: { gt: 0 }, order: { studentId, status: { not: "CANCELLED" }, ...(excludeOrderId && { id: { not: excludeOrderId } }) } },
    select: { supportedQty: true, exchangedFromProductId: true, sku: { select: { productId: true } } },
  });
  return subtractUsed(policy.limits, used.map((u) => ({
    productId: policy.keyFor(u.exchangedFromProductId ?? u.sku.productId), supportedQty: u.supportedQty,
  })));
}

export function subtractUsed(supportByProduct: Map<string, number>, used: { productId: string; supportedQty: number }[]) {
  const left = new Map(supportByProduct);
  for (const u of used) left.set(u.productId, Math.max(0, (left.get(u.productId) ?? 0) - u.supportedQty));
  return left;
}

// 주문 품목마다 나라 지원 수량을 나눈다. 지원 한도는 품목(product) 단위라, 같은 품목이 여러 줄이어도 합쳐서 한도까지만 지원한다.
export function splitSupported<T extends { productId: string; quantity: number }>(items: T[], supportByProduct: Map<string, number>) {
  const left = new Map(supportByProduct);
  return items.map((item) => {
    const supportedQty = Math.min(item.quantity, left.get(item.productId) ?? 0);
    left.set(item.productId, (left.get(item.productId) ?? 0) - supportedQty);
    return { ...item, supportedQty };
  });
}

// 학교 판매 품목 카드가 이 학생에게 보이는지. 학생 성별은 등록 폼 값("남"/"여"/"기타"), "기타"는 모두 본다.
// 성별을 비워 등록한 학생(어드민 직접 등록)은 기타처럼 모든 품목을 보여 준다
export function visibleTo(productGender: "MALE" | "FEMALE" | "UNISEX", studentGender: string) {
  return productGender === "UNISEX" || studentGender === "기타" || !studentGender || productGender === (studentGender === "여" ? "FEMALE" : "MALE");
}

// 품목 수령 방법을 바꾼다(택배비는 받지 않는다). 택배로 바꿀 때 주소가 오면 같이 저장한다.
// 같은 사이즈가 매장 수령·택배 두 줄로 나뉘어 있으면 unique(orderId, skuId, fulfillment) 위반(P2002)으로 막힌다.
export async function setFulfillment(tx: Prisma.TransactionClient, orderId: string, itemIds: string[], fulfillment: "PICKUP" | "DELIVERY", deliveryAddress?: string) {
  await tx.orderItem.updateMany({ where: { id: { in: itemIds }, orderId }, data: { fulfillment } });
  if (deliveryAddress) await tx.order.update({ where: { id: orderId }, data: { deliveryAddress } });
}
