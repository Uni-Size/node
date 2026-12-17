import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { OPEN_STATUSES, paymentSummary, readyToHand, settled } from "./orders";
import { RESERVED_STATUSES } from "./presentation";

// 스태프가 손대야 다음 단계로 넘어가는 주문 대기열(입장 승인과 같은 방식). tab = 처리할 주문 상세 탭.
// 주문 확인 = 승인 + 재고 확인. 승인은 재고와 상관없이 예약을 잡고(재고 때문에 막지 않는다), 재고 확인은 승인 뒤에만 된다.
// 같은 스태프가 이어서 하는 일이라 한 목록에 두고, 승인하면 그 자리에서 재고 확인 전 주문으로 바뀐다.
export const QUEUES = {
  review: { label: "주문 확인", tab: "stock", desc: "학부모가 확정한 주문을 승인하고, 승인된 주문의 재고(동복)를 확인합니다. 승인은 재고와 상관없이 예약을 잡습니다." },
  payment: { label: "결제 확인", tab: "counter", desc: "승인됐는데 받을 돈이나 돌려줄 돈이 남은 주문입니다. 결제 탭에서 결제·환불을 기록하세요." },
  handover: { label: "수령·택배", tab: "prep", desc: "준비가 끝나 지금 넘겨주거나 택배로 보낼 수 있는 품목이 있는 주문입니다." },
} as const;
export type QueueType = keyof typeof QUEUES;
export const QUEUE_TYPES = Object.keys(QUEUES) as QueueType[];
export const isQueueType = (v: string): v is QueueType => v in QUEUES;

const reserved: OrderStatus[] = [...RESERVED_STATUSES];
const where: Record<QueueType, Prisma.OrderWhereInput> = {
  review: { OR: [{ status: "PENDING_APPROVAL" }, { status: { in: reserved }, items: { some: { stock: "UNCHECKED" } } }] },
  payment: { status: { in: reserved } },
  handover: { status: { in: OPEN_STATUSES } },
};

type PayOrder = Parameters<typeof paymentSummary>[0];
type QueueItem = PayOrder["items"][number] & Parameters<typeof readyToHand>[0] & { fulfillment: "PICKUP" | "DELIVERY" };
// checking: 누가 지금 재고 확인 중인지(주문 확인 대기열만). 아래 stockChecking 참고.
type QueueOrder = Omit<PayOrder, "items"> & { items: QueueItem[]; checking?: Checking | null };
type Checking = { name: string; at: Date };
// DB로 거를 수 없는 조건(결제 잔액, 준비 완료)은 불러온 뒤 거른다
export function inQueue(type: QueueType, o: QueueOrder) {
  if (type === "payment") return ["AWAITING", "REFUND"].includes(paymentSummary(o).state);
  if (type === "handover") return o.items.some(readyToHand);
  return true;
}

// 대기열 안에서 상태별로 나눠 보는 필터(?f=). 칩에 건수를 붙여 보여 준다.
// hint: 그 칩이 어떤 경우인지 한 줄 설명(칩 아래에 보여 준다). group: 기준이 두 개인 대기열에서 칩을 묶는 이름.
// 이름은 시스템의 다른 화면과 맞춘다(결제 상태: 결제 대기·환불 필요, 수령 버튼이 막힐 때: 결제 필요).
const appliedBy = (o: QueueOrder, m: "PICKUP" | "DELIVERY") => o.items.some((i) => i.fulfillment === m);
export const CHECKING_MINUTES = 20; // 재고 확인 중으로 보는 시간(아래 stockChecking)
type QueueFilter = { key: string; label: string; hint: string; group?: string; test: (o: QueueOrder) => boolean };
export const QUEUE_FILTERS: Record<QueueType, QueueFilter[]> = {
  review: [
    { key: "pending", label: "승인 대기", hint: "학부모가 주문을 확정했고, 스태프 승인을 기다리는 주문", test: (o) => o.status === "PENDING_APPROVAL" },
    { key: "stock", label: "재고 확인 전", hint: "승인됐지만 아직 아무도 재고 확인을 시작하지 않은 주문", test: (o) => o.status !== "PENDING_APPROVAL" && !o.checking },
    { key: "checking", label: "재고 확인 중", hint: `최근 ${CHECKING_MINUTES}분 안에 스태프가 재고 확인 탭을 연 주문`, test: (o) => o.status !== "PENDING_APPROVAL" && !!o.checking },
  ],
  payment: [
    { key: "due", label: "결제 대기", hint: "승인 후 학부모가 낼 돈이 남은 주문", test: (o) => paymentSummary(o).state === "AWAITING" },
    { key: "refund", label: "환불 필요", hint: "품목을 줄이거나 빼서 돌려줄 돈이 생긴 주문", test: (o) => paymentSummary(o).state === "REFUND" },
  ],
  handover: [
    // 수령 방법은 준비 상태와 상관없이 학부모가 어떻게 신청했는지로 본다
    { key: "pickup", group: "수령 방법", label: "매장", hint: "매장에서 받기로 신청한 품목이 있는 주문", test: (o) => appliedBy(o, "PICKUP") },
    { key: "delivery", group: "수령 방법", label: "택배", hint: "택배로 신청한 품목이 있는 주문", test: (o) => appliedBy(o, "DELIVERY") },
    { key: "paid", group: "결제", label: "결제 완료", hint: "결제가 끝나 지금 수령·발송 처리할 수 있는 주문", test: (o) => settled(paymentSummary(o).state) },
    { key: "unpaid", group: "결제", label: "결제 필요", hint: "결제를 먼저 받아야 수령·발송 처리할 수 있는 주문", test: (o) => !settled(paymentSummary(o).state) },
  ],
};

// 검색어: 띄어쓰기로 나눈 단어가 모두 학생 이름·학교·주문번호·연락처 중 어딘가에 걸려야 한다(학생 관리 검색과 같은 규칙).
type Searchable = { orderNumber: string; student: { name: string; guardianPhone: string; school: { name: string } } };
export function matchQuery(o: Searchable, q?: string) {
  const words = q?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  return words.every((w) => {
    const digits = w.replace(/\D/g, "");
    return [o.student.name, o.student.school.name, o.orderNumber].some((v) => v.toLowerCase().includes(w))
      || (digits.length >= 3 && o.student.guardianPhone.includes(digits));
  });
}

const include = {
  student: { select: { name: true, gender: true, guardianPhone: true, school: { select: { name: true } } } },
  items: { select: {
    id: true, quantity: true, receivedQty: true, supportedQty: true, unitPrice: true, nameTagAttachmentQty: true, stock: true, alteration: true, nameTag: true, fulfillment: true,
    // 수령·택배: 계절별 수령 방법 칸, 수령한 품목 칸
    sku: { select: { size: true, product: { select: { name: true, pattern: { select: { season: true } } } } } },
  } },
  payments: { select: { amount: true } },
} satisfies Prisma.OrderInclude;

// 재고 확인 중: 최근 CHECKING_MINUTES 안에 스태프가 주문 상세의 재고 확인 탭을 연 기록(접속기록 PAGE_VIEWED, metadata.tab = "stock").
// 따로 저장하지 않고 이미 남는 접속기록에서 읽는다(운영 DB 스키마를 바꾸지 않으려고). 확인을 끝내면 대기열에서 빠진다.
export async function stockChecking(orderIds: string[], now = new Date()) {
  if (!orderIds.length) return new Map<string, Checking>();
  const logs = await prisma.auditLog.findMany({
    where: {
      action: "PAGE_VIEWED", entityType: "Page", entityId: { in: orderIds.map((id) => `/admin/orders/${id}`) },
      createdAt: { gte: new Date(now.getTime() - CHECKING_MINUTES * 60_000) }, metadata: { path: ["tab"], equals: "stock" },
    },
    orderBy: { createdAt: "desc" }, select: { entityId: true, createdAt: true, user: { select: { name: true } } },
  });
  const map = new Map<string, Checking>();
  for (const l of logs) {
    const id = l.entityId.slice("/admin/orders/".length);
    if (!map.has(id)) map.set(id, { name: l.user?.name ?? "스태프", at: l.createdAt }); // 가장 최근 기록
  }
  return map;
}

// 먼저 들어온 주문부터
export async function loadQueue(type: QueueType, schoolId?: string) {
  const orders = (await prisma.order.findMany({ where: { ...where[type], ...(schoolId && { student: { schoolId } }) }, orderBy: { createdAt: "asc" }, include }))
    .filter((o) => inQueue(type, o));
  if (type !== "review") return orders.map((o) => ({ ...o, checking: null }));
  const checking = await stockChecking(orders.filter((o) => o.status !== "PENDING_APPROVAL").map((o) => o.id));
  return orders.map((o) => ({ ...o, checking: checking.get(o.id) ?? null }));
}

// 사이드바 배지: 메뉴 이름 → 대기 건수
// ponytail: 진행 중 주문을 매 화면마다 다 불러와 센다. 주문이 수천 건이 되면 결제 잔액을 칸으로 저장해 count로 바꿀 것.
export async function queueCounts() {
  const counts = await Promise.all(QUEUE_TYPES.map(async (t) => [QUEUES[t].label, (await loadQueue(t)).length] as const));
  return Object.fromEntries(counts);
}
