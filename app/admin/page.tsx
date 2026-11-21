import Link from "next/link";
import { Bell, CheckCircle2, Clock3, Package, ShoppingBag, Users } from "lucide-react";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { orderStatusLabel, statusVariant } from "@/lib/presentation";
import { isFittingNow, loadSchoolFilter } from "@/lib/school-filter";
import { WarningIcon } from "@/components/icons/icons";
import { Badge } from "@/components/ui/Badge";
import { Table, type Column } from "@/components/ui/Table";
import { SchoolFilter } from "@/components/school-filter";

export const dynamic = "force-dynamic";

// 지표 아이콘 색: 상태색 050 배경 + 600 아이콘 (unisize Status 규칙)
const tone = {
  blue: "bg-blue-050 text-blue-600",
  primary: "bg-primary-050 text-primary-500",
  green: "bg-green-050 text-green-600",
  yellow: "bg-yellow-050 text-yellow-600",
};

type SchoolRow = { id: string; students: number; pending: number; backordered: number; preparing: number; ready: number };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ school?: string }> }) {
  const { schools, school, schoolId } = await loadSchoolFilter((await searchParams).school);
  const q = schoolId ? `?school=${schoolId}` : "";
  // 학교를 고르면 모든 숫자를 그 학교 주문·학생·품목으로 좁힌다.
  const byOrder: Prisma.OrderWhereInput = schoolId ? { student: { schoolId } } : {};
  const byItem: Prisma.OrderItemWhereInput = schoolId ? { order: { student: { schoolId } } } : {};

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [todayStudents, pendingApproval, todayReady, sentMessages, inventory, recentOrders, activeWork, openPurchaseOrders, rows] = await Promise.all([
    prisma.student.count({ where: { createdAt: { gte: startOfDay }, ...(schoolId && { schoolId }) } }),
    prisma.order.count({ where: { status: "PENDING_APPROVAL", ...byOrder } }),
    prisma.order.count({ where: { readyAt: { gte: startOfDay }, ...byOrder } }),
    prisma.messageLog.count({ where: { createdAt: { gte: startOfDay }, status: "SENT", ...(schoolId && { order: byOrder }) } }),
    prisma.inventory.findMany({ where: schoolId ? { sku: { product: { schools: { some: { schoolId } } } } } : undefined, select: { onHand: true, reserved: true } }),
    prisma.order.findMany({ where: byOrder, take: 5, orderBy: { createdAt: "desc" }, include: { student: { include: { school: true } }, items: { select: { quantity: true } } } }),
    prisma.orderItem.count({ where: { OR: [{ alteration: "IN_PROGRESS" }, { nameTag: "IN_PROGRESS" }], ...byItem } }),
    prisma.purchaseOrder.count({ where: { receivedAt: null, status: { not: "DRAFT" } } }),
    // 학교별 현황: 학교 수가 많아도 쿼리 한 번(학교마다 따로 세지 않음)
    prisma.$queryRaw<SchoolRow[]>`
      SELECT s."id",
        (SELECT COUNT(*) FROM "Student" st WHERE st."schoolId" = s."id")::int AS "students",
        COUNT(o."id") FILTER (WHERE o."status" = 'PENDING_APPROVAL')::int AS "pending",
        COUNT(o."id") FILTER (WHERE o."status" = 'APPROVED')::int AS "backordered",
        COUNT(o."id") FILTER (WHERE o."status" IN ('ALLOCATED', 'PREPARING'))::int AS "preparing",
        COUNT(o."id") FILTER (WHERE o."status" = 'READY')::int AS "ready"
      FROM "School" s
      LEFT JOIN "Student" st ON st."schoolId" = s."id"
      LEFT JOIN "Order" o ON o."studentId" = st."id"
      GROUP BY s."id"`,
  ]);
  const zeroStock = inventory.filter((item) => item.onHand - item.reserved <= 0).length;

  const metrics = [
    { label: "오늘 등록 학생", value: todayStudents, unit: "명", note: "오늘 생성된 학생 기준", Icon: Users, tone: tone.blue },
    { label: "승인 대기 주문", value: pendingApproval, unit: "건", note: "확인이 필요해요", warn: true, Icon: ShoppingBag, tone: tone.primary },
    { label: "오늘 준비 완료", value: todayReady, unit: "건", note: `문자 발송 ${sentMessages}건`, Icon: CheckCircle2, tone: tone.green },
    { label: "가용재고 없는 품목", value: zeroStock, unit: "SKU", note: "재고 확인 필요", warn: true, Icon: Package, tone: tone.yellow },
  ];

  const attention = [
    { label: "승인 대기 주문", desc: "승인을 기다리는 주문입니다.", value: pendingApproval, Icon: WarningIcon, tone: tone.yellow, href: `/admin/orders?status=pending${schoolId ? `&school=${schoolId}` : ""}` },
    { label: "진행 중인 작업", desc: "수선 또는 명찰 작업 중입니다.", value: activeWork, Icon: Clock3, tone: tone.primary, href: `/admin/orders/work${q}` },
    { label: "미입고 발주", desc: "입고가 완료되지 않은 발주입니다. (전체 학교)", value: openPurchaseOrders, Icon: Package, tone: tone.blue, href: "/admin/stock/purchases" },
  ];

  const columns: Column<(typeof recentOrders)[number]>[] = [
    { key: "orderNumber", header: "주문번호", render: (o) => <Link href={`/admin/orders/${o.id}`} className="font-semibold text-primary-600 hover:underline">{o.orderNumber}</Link> },
    { key: "student", header: "학생", render: (o) => o.student.name },
    { key: "school", header: "학교", render: (o) => o.student.school.name },
    { key: "qty", header: "수량", align: "right", render: (o) => `${o.items.reduce((sum, item) => sum + item.quantity, 0)}개` },
    { key: "status", header: "상태", render: (o) => <Badge size="small" variant={statusVariant(o.status)}>{orderStatusLabel[o.status]}</Badge> },
  ];

  // 학교별 현황: 측정 기간 중인 학교 → 처리할 일이 많은 학교 순
  const stats = new Map(rows.map((r) => [r.id, r]));
  const schoolRows = schools
    .map((s) => ({ ...s, ...(stats.get(s.id) ?? { students: 0, pending: 0, backordered: 0, preparing: 0, ready: 0 }), fitting: isFittingNow(s) }))
    .sort((a, b) => Number(b.fitting) - Number(a.fitting) || b.pending + b.backordered - (a.pending + a.backordered) || a.name.localeCompare(b.name, "ko"));
  const count = (n: number, href: string, warn = false) =>
    n === 0 ? <span className="text-gray-300">0</span> : <Link href={href} className={`font-semibold hover:underline ${warn ? "text-yellow-700" : "text-gray-900"}`}>{n}</Link>;
  const schoolColumns: Column<(typeof schoolRows)[number]>[] = [
    { key: "name", header: "학교", render: (s) => (
      <div className="whitespace-nowrap">
        <Link href={`/admin?school=${s.id}`} className="font-semibold text-primary-600 hover:underline">{s.name}</Link> <small className="text-11 text-gray-500">{s.year}</small>
        {s.fitting && <span className="ml-2"><Badge size="small" variant="info">측정 중</Badge></span>}
      </div>
    ) },
    { key: "students", header: "학생", align: "right", render: (s) => s.students },
    { key: "pending", header: "승인 대기", align: "right", render: (s) => count(s.pending, `/admin/orders?status=pending&school=${s.id}`, true) },
    { key: "backordered", header: "발주 대기", align: "right", render: (s) => count(s.backordered, `/admin/orders?status=backordered&school=${s.id}`, true) },
    { key: "preparing", header: "준비 중", align: "right", render: (s) => count(s.preparing, `/admin/orders?status=preparing&school=${s.id}`) },
    { key: "ready", header: "수령 가능", align: "right", render: (s) => count(s.ready, `/admin/orders?status=ready&school=${s.id}`) },
  ];

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">{school ? `${school.name} 운영 현황` : "매장 운영 현황"}</h1>
          <p className="mt-1 text-13 text-gray-500">{school ? "선택한 학교의 실시간 현황입니다." : "전체 학교의 실시간 현황입니다."}</p>
        </div>
        <div className="flex items-center gap-3">
          <SchoolFilter schools={schools} value={schoolId} />
          <button type="button" aria-label="알림" className="relative grid place-items-center w-10.5 h-10.5 rounded-lg bg-white border border-gray-200 text-gray-700">
            <Bell className="w-4.5 h-4.5" />
            <span aria-hidden className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-white" />
          </button>
        </div>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 my-7">
        {metrics.map(({ label, value, unit, note, warn, Icon, tone }) => (
          <article key={label} className="relative p-5 bg-white border border-gray-200 rounded-xl">
            <span className={`absolute top-4.5 right-4.5 grid place-items-center w-9.5 h-9.5 rounded-lg ${tone}`}><Icon className="w-4.5 h-4.5" /></span>
            <p className="text-13 text-gray-500">{label}</p>
            <h2 className="mt-3.5 mb-2 text-32 font-bold text-gray-900">{value} <small className="text-12 font-medium text-gray-500">{unit}</small></h2>
            <span className={`text-12 ${warn ? "text-yellow-700" : "text-green-700"}`}>{note}</span>
          </article>
        ))}
      </section>

      {!school && (
        <section className="mb-7">
          <div className="mb-3">
            <h2 className="text-16 font-semibold text-gray-900">학교별 현황</h2>
            <p className="mt-1 text-12 text-gray-500">측정 기간 중인 학교, 처리할 주문이 많은 학교 순입니다. 숫자를 누르면 해당 주문으로 이동합니다.</p>
          </div>
          <Table columns={schoolColumns} data={schoolRows} getRowKey={(s) => s.id} emptyMessage="등록된 학교가 없습니다." />
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div>
          <div className="flex items-end justify-between mb-3">
            <div>
              <h2 className="text-16 font-semibold text-gray-900">최근 주문</h2>
              <p className="mt-1 text-12 text-gray-500">최신 주문과 처리 상태입니다.</p>
            </div>
            <Link href={`/admin/orders${q}`} className="text-13 font-semibold text-primary-600">전체 보기</Link>
          </div>
          <Table columns={columns} data={recentOrders} getRowKey={(o) => o.id} emptyMessage="등록된 주문이 없습니다." />
        </div>

        <div className="bg-white border border-gray-200 rounded-xl self-start">
          <div className="px-5 py-5 border-b border-gray-200">
            <h2 className="text-16 font-semibold text-gray-900">처리가 필요해요</h2>
            <p className="mt-1 text-12 text-gray-500">DB에 기록된 운영 항목</p>
          </div>
          {attention.map(({ label, desc, value, Icon, tone, href }) => (
            <Link key={label} href={href} className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 last:border-b-0 hover:bg-gray-050">
              <span className={`grid place-items-center w-9 h-9 rounded-lg ${tone}`}><Icon className="w-4.5 h-4.5" /></span>
              <p className="flex-1">
                <b className="block text-13 font-semibold text-gray-900">{label}</b>
                <small className="block mt-0.5 text-11 text-gray-500">{desc}</small>
              </p>
              <strong className="text-18 font-bold text-gray-900">{value}</strong>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
