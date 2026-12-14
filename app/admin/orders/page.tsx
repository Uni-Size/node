import { logStaffView } from "@/lib/admin-api";
import Link from "next/link";
import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { paymentSummary, readyToHand } from "@/lib/orders";
import { orderStatusLabel, paymentStateLabel, paymentVariant, RESERVED_STATUSES, statusVariant } from "@/lib/presentation";
import { loadSchoolFilter } from "@/lib/school-filter";
import { buttonClass, Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { OrderActions } from "@/components/order-actions";
import { SchoolFilter } from "@/components/school-filter";
import { RefreshButton } from "@/components/auto-refresh";

export const dynamic = "force-dynamic";

const time = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

// ponytail: 최근 200건까지만 그린다. 학교·상태·검색으로 좁히는 전제. 그래도 넘치는 일이 잦으면 페이지 나누기를 붙인다.
const LIMIT = 200;

// 결제·환불 탭(카운터): 결제 대기 + 환불 필요. 저장된 상태가 아니라 결제 장부에서 계산한다(paymentSummary): 주문을 불러와 거른다.
const tabs: { key: string; label: string; statuses?: OrderStatus[]; awaitingPayment?: true }[] = [
  { key: "all", label: "전체" },
  { key: "pending", label: "승인 대기", statuses: ["PENDING_APPROVAL"] },
  { key: "paying", label: "결제·환불", statuses: [...RESERVED_STATUSES], awaitingPayment: true },
  { key: "preparing", label: "준비 중", statuses: ["APPROVED", "PREPARING"] },
  { key: "ready", label: "수령 가능", statuses: ["READY"] },
  { key: "partial", label: "일부 수령", statuses: ["PARTIALLY_RECEIVED"] },
];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ school?: string; status?: string; q?: string }> }) {
  const params = await searchParams;
  await logStaffView("/admin/orders", params);
  const { schools, school, schoolId } = await loadSchoolFilter(params.school);
  const tab = tabs.find((t) => t.key === params.status) ?? tabs[0];
  const search = params.q?.trim() ?? "";

  const scope: Prisma.OrderWhereInput = {
    ...(schoolId && { student: { schoolId } }),
    ...(search && { OR: [{ orderNumber: { contains: search, mode: "insensitive" } }, { student: { name: { contains: search } } }] }),
  };
  const where: Prisma.OrderWhereInput = { ...scope, ...(tab.statuses && { status: { in: tab.statuses } }) };
  const awaiting = (o: Parameters<typeof paymentSummary>[0]) => ["AWAITING", "REFUND"].includes(paymentSummary(o).state);
  // ponytail: 결제 대기 탭·개수는 진행 중 주문을 모두 불러와 거른다. 진행 중 주문이 수천 건이 되면 결제 상태를 컬럼으로 저장한다.
  const [found, total, active, ...counts] = await Promise.all([
    prisma.order.findMany({ where, ...(!tab.awaitingPayment && { take: LIMIT }), orderBy: { createdAt: tab.statuses ? "asc" : "desc" }, include: { student: { include: { school: true } }, items: true, payments: { select: { amount: true } } } }),
    prisma.order.count({ where }),
    prisma.order.findMany({ where: { ...scope, status: { in: [...RESERVED_STATUSES] } }, select: { status: true, shippingFee: true, nameTagBundleQty: true, nameTagBundlePrice: true, items: { select: { quantity: true, supportedQty: true, unitPrice: true, nameTagAttachmentQty: true } }, payments: { select: { amount: true } } } }),
    ...tabs.map((t) => t.awaitingPayment ? Promise.resolve(0) : prisma.order.count({ where: { ...scope, ...(t.statuses && { status: { in: t.statuses } }) } })),
  ]);
  const orders = tab.awaitingPayment ? found.filter(awaiting).slice(0, LIMIT) : found;
  counts[tabs.findIndex((t) => t.awaitingPayment)] = active.filter(awaiting).length;
  const shown = tab.awaitingPayment ? active.filter(awaiting).length : total;

  // 탭·검색을 바꿔도 학교 필터는 유지
  const link = (status: string) => {
    const query = new URLSearchParams({ ...(status !== "all" && { status }), ...(schoolId && { school: schoolId }), ...(search && { q: search }) }).toString();
    return query ? `/admin/orders?${query}` : "/admin/orders";
  };

  const columns: Column<(typeof orders)[number]>[] = [
    { key: "orderNumber", header: "주문번호", render: (o) => <Link href={`/admin/orders/${o.id}`} className="font-semibold text-primary-600 hover:underline">{o.orderNumber}</Link> },
    { key: "createdAt", header: "주문 시각", render: (o) => <span className="whitespace-nowrap text-gray-600">{time(o.createdAt)}</span> },
    { key: "student", header: "학생", render: (o) => o.student.name },
    ...(school ? [] : [{ key: "school", header: "학교", render: (o: (typeof orders)[number]) => o.student.school.name }]),
    { key: "qty", header: "품목", align: "right", render: (o) => `${o.items.reduce((sum, item) => sum + item.quantity, 0)}개` },
    { key: "amount", header: "금액", align: "right", render: (o) => `${o.items.reduce((sum, item) => sum + (item.quantity - item.supportedQty) * item.unitPrice, o.shippingFee).toLocaleString("ko-KR")}원` },
    { key: "status", header: "상태", render: (o) => <Badge size="small" variant={statusVariant(o.status)}>{orderStatusLabel[o.status]}</Badge> },
    { key: "payment", header: "결제", render: (o) => { const p = paymentSummary(o).state; return (RESERVED_STATUSES as readonly string[]).includes(o.status) || p === "PAID" || p === "REFUND" ? <Badge size="small" variant={paymentVariant[p]}>{paymentStateLabel[p]}</Badge> : <span className="text-12 text-gray-400">-</span>; } },
    { key: "action", header: "처리", render: (o) => o.status === "PREPARING" && !awaiting(o)
      // 준비는 품목별로 한다: 진행도를 보여주고 상세 화면으로
      ? <Link href={`/admin/orders/${o.id}`} className="text-12 font-semibold text-primary-600 hover:underline whitespace-nowrap">품목 준비 {o.items.filter((i) => i.preparedQty >= i.quantity).length}/{o.items.length}</Link>
      : <OrderActions id={o.id} status={o.status} handover={o.items.filter(readyToHand).length} payment={paymentSummary(o).state} /> },
  ];

  return (
    <>
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">주문 관리{school && <small className="ml-2 text-14 font-medium text-gray-500">{school.name}</small>}</h1>
          <p className="mt-1 text-13 text-gray-500">데이터베이스에 등록된 주문을 관리합니다.</p>
        </div>
        <Link href={schoolId ? `/admin?school=${schoolId}` : "/admin"} className={buttonClass("outline", "small")}>대시보드</Link>
      </header>

      <section className="mt-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form className="flex w-full sm:w-auto items-center gap-2" role="search">
            {tab.key !== "all" && <input type="hidden" name="status" value={tab.key} />}
            {schoolId && <input type="hidden" name="school" value={schoolId} />}
            <div className="flex-1 sm:w-72"><Input name="q" size="sm" fullWidth defaultValue={search} placeholder="주문번호, 학생 이름 검색" aria-label="주문 검색" /></div>
            <Button type="submit" variant="outline" size="small" className="h-9!">검색</Button>
          </form>
          <SchoolFilter schools={schools} value={schoolId} />
        </div>
        <div className="flex items-end gap-3 mt-4 mb-3 border-b border-gray-200">
        <nav className="flex flex-1 gap-6 text-13 overflow-x-auto" aria-label="주문 상태">
          {tabs.map((t, i) => (
            <Link key={t.key} href={link(t.key)} aria-current={t === tab ? "page" : undefined}
              className={`flex items-center gap-1.5 pb-2.5 whitespace-nowrap ${t === tab ? "-mb-px border-b-2 border-primary-900 font-semibold text-primary-900" : "text-gray-500 hover:text-gray-900"}`}>
              {t.label} <span className="px-1.5 rounded-full bg-gray-100 text-11 text-gray-600">{counts[i]}</span>
            </Link>
          ))}
        </nav>
        <div className="pb-1.5 shrink-0"><RefreshButton /></div>
        </div>
        <Table columns={columns} data={orders} getRowKey={(o) => o.id} emptyMessage={search ? `'${search}' 검색 결과가 없습니다.` : "해당하는 주문이 없습니다."} />
        {shown > LIMIT && <p className="mt-3 text-12 text-gray-500">최근 {LIMIT}건만 표시합니다(전체 {shown}건). 학교·상태·검색으로 좁혀주세요.</p>}
      </section>
    </>
  );
}
