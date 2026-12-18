import { Fragment } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { logStaffView } from "@/lib/admin-api";
import { loadSchoolFilter } from "@/lib/school-filter";
import { paymentSummary, settled } from "@/lib/orders";
import { isQueueType, loadQueue, matchQuery, QUEUE_FILTERS, QUEUES, type QueueType } from "@/lib/staff-queue";
import { Button, buttonClass } from "@/components/ui/Button";
import { Table, type Column } from "@/components/ui/Table";
import { Badge, GenderBadge } from "@/components/ui/Badge";
import { seasonLabel, uniformSeasons } from "@/lib/presentation";
import { OrderActions } from "@/components/order-actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { SchoolFilter } from "@/components/school-filter";
import { Pagination, pageHref, paginate } from "@/components/pagination";

export const dynamic = "force-dynamic";

const time = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const ago = (d: Date) => { const m = Math.floor((Date.now() - d.getTime()) / 60_000); return m < 1 ? "방금" : `${m}분 전`; };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const tel = (p: string) => p.replace(/^(\d{3})(\d{3,4})(\d{4})$/, "$1-$2-$3");

// 스태프 처리 대기열(주문 확인·결제 확인·수령·택배). 입장 승인처럼 먼저 온 순서로, 10초마다 새로 그린다.
export default async function QueuePage({ params, searchParams }: { params: Promise<{ type: string }>; searchParams: Promise<{ school?: string; q?: string; f?: string; page?: string }> }) {
  const { type } = await params;
  if (!isQueueType(type)) notFound();
  const sp = await searchParams;
  await logStaffView(`/admin/queue/${type}`, sp);
  const queue = QUEUES[type];
  const { schools, school, schoolId } = await loadSchoolFilter(sp.school);
  const all = await loadQueue(type, schoolId);
  // 검색어로 먼저 거르고, 상태 칩(f)은 그 결과 안에서 나눈다(칩 건수도 검색 결과 기준)
  const q = sp.q?.trim() ?? "";
  const searched = all.filter((o) => matchQuery(o, q));
  const filters = QUEUE_FILTERS[type];
  const filter = filters.find((x) => x.key === sp.f);
  const matched = filter ? searched.filter(filter.test) : searched;
  const { page, pages, slice } = paginate(sp.page, matched.length);
  const orders = slice(matched);
  const link = (f?: string) => `?${new URLSearchParams(Object.entries({ school: schoolId, q, f }).filter((e): e is [string, string] => !!e[1]))}`;

  type Row = (typeof orders)[number];
  const pending = (o: Row) => o.status === "PENDING_APPROVAL";
  // 주문 확인은 승인 전이면 결제 탭(주문 내용·금액), 승인 뒤면 재고 확인 탭으로 연다
  const detail = (o: Row) => `/admin/orders/${o.id}?tab=${type === "review" && pending(o) ? "counter" : queue.tab}`;
  const sum = (items: Row["items"]) => items.reduce((n, i) => n + i.quantity - i.receivedQty, 0);
  const content: Record<Exclude<QueueType, "handover">, (o: Row) => React.ReactNode> = {
    review: (o) => pending(o)
      ? <div className="whitespace-nowrap"><Badge size="small" variant="warning">승인 대기</Badge><small className="block mt-0.5 text-11 text-gray-500">품목 {sum(o.items)}벌 · 결제 {won(paymentSummary(o).total)}</small></div>
      : o.checking
        ? <div className="whitespace-nowrap"><Badge size="small" variant="success">재고 확인 중</Badge><small className="block mt-0.5 text-11 text-gray-500">{o.checking.name} · {ago(o.checking.at)} · 확인 전 {o.items.filter((i) => i.stock === "UNCHECKED").length}개</small></div>
        : <div className="whitespace-nowrap"><Badge size="small" variant="info">재고 확인 전</Badge><small className="block mt-0.5 text-11 text-gray-500">확인 전 {o.items.filter((i) => i.stock === "UNCHECKED").length}개 품목</small></div>,
    payment: (o) => {
      const { state, balance } = paymentSummary(o);
      return state === "REFUND"
        ? <span className="whitespace-nowrap"><Badge size="small" variant="error">환불 필요</Badge> <b>{won(-balance)}</b></span>
        : <span className="whitespace-nowrap"><Badge size="small" variant="warning">결제 대기</Badge> <b>{won(balance)}</b></span>;
    },
  };
  const actionLabel = (o: Row) => (pending(o) ? "상세" : o.checking ? "이어서 확인" : "재고 확인");

  const columns: Column<Row>[] = [
    { key: "student", header: "학생", render: (o) => <div className="whitespace-nowrap"><b className="font-semibold">{o.student.name}</b> <GenderBadge gender={o.student.gender} /><small className="block text-11 text-gray-500">{o.student.school.name} · {tel(o.student.guardianPhone)}</small></div> },
    { key: "order", header: "주문", render: (o) => <div className="whitespace-nowrap"><Link href={detail(o)} className="font-semibold text-primary-600 hover:underline">{o.orderNumber}</Link><small className="block text-11 text-gray-500">{time(o.createdAt)}</small></div> },
    ...(type !== "handover" ? [{ key: "content", header: queue.label, render: content[type] }] : []),
    // 수령·택배: 학부모가 신청한 수령 방법을 계절별로(주문 수량 기준, 준비 상태와 무관) + 수령한 품목
    ...(type === "handover" ? [{ key: "method", header: "신청한 수령 방법", render: (o: Row) => (
      // 묶음은 칸 가운데, 줄은 왼쪽 끝을 맞춘다(표 칸이 가운데 정렬이라 줄마다 따로 가운데로 가지 않게)
      // 계절 | 매장 | 택배 고정 폭 칸: 행마다 숫자 자리 수가 달라도 같은 위치에 온다
      <div className="inline-grid grid-cols-[2rem_3.5rem_3.5rem] gap-y-0.5 items-baseline text-12 text-left whitespace-nowrap tabular-nums">
        {uniformSeasons.map((season) => {
          const items = o.items.filter((i) => i.sku.product.pattern.season === season);
          if (!items.length) return null;
          const n = (m: "PICKUP" | "DELIVERY") => items.filter((i) => i.fulfillment === m).reduce((t, i) => t + i.quantity, 0);
          const pickup = n("PICKUP"), parcel = n("DELIVERY");
          return (
            <Fragment key={season}>
              <b className="font-semibold text-gray-700">{seasonLabel[season]}</b>
              <span className={pickup ? "text-gray-900" : "text-gray-300"}>매장 <b>{pickup}</b></span>
              <span className={parcel ? "text-primary-700" : "text-gray-300"}>택배 <b>{parcel}</b></span>
            </Fragment>
          );
        })}
        {!settled(paymentSummary(o).state) && <small className="col-span-3 text-11 font-semibold text-red-600">결제 필요</small>}
      </div>
    ) }, { key: "received", header: "수령한 품목", render: (o: Row) => {
      const got = o.items.filter((i) => i.receivedQty > 0);
      if (!got.length) return <span className="text-gray-300">-</span>;
      return (
        // 품목 | 사이즈 × 수량 | 방법 세 칸으로 나눠 줄마다 세로로 맞춘다
        <div className="inline-grid grid-cols-[auto_auto_auto] gap-x-2 gap-y-0.5 items-baseline text-12 text-left whitespace-nowrap tabular-nums">
          {got.map((i) => (
            <Fragment key={i.id}>
              <span>{i.sku.product.name}</span>
              <span className="text-right"><b>{i.sku.size}</b> × {i.receivedQty}{i.receivedQty < i.quantity && <span className="text-gray-400">/{i.quantity}</span>}</span>
              <span className={`text-11 ${i.fulfillment === "DELIVERY" ? "text-primary-700" : "text-gray-500"}`}>{i.fulfillment === "DELIVERY" ? "택배 발송" : "매장 수령"}</span>
            </Fragment>
          ))}
        </div>
      );
    } }] : []),
    // 처리 버튼은 주문 확인에만(승인·재고 확인). 결제·수령은 주문번호를 눌러 상세 탭에서 처리한다.
    ...(type === "review" ? [{ key: "action", header: "처리", render: (o: Row) => (
      <div className="flex items-center justify-center gap-2">
        <OrderActions id={o.id} status={o.status} />
        <Link href={detail(o)} className="px-2.5 py-1.5 rounded-md border border-gray-200 text-12 whitespace-nowrap hover:border-gray-400">{actionLabel(o)}</Link>
      </div>
    ) }] : []),
  ];

  return (
    <>
      <AutoRefresh seconds={10} renderedAt={Date.now()} />
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">{queue.label}{school && <small className="ml-2 text-14 font-medium text-gray-500">{school.name}</small>}</h1>
        <p className="mt-1 text-13 text-gray-500">{queue.desc}</p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-7">
        <h2 className="text-16 font-semibold text-gray-900">처리 대기 <span className="text-primary-600">{all.length}</span></h2>
        <SchoolFilter schools={schools} value={schoolId} />
      </div>

      {/* GET 폼: 조건이 주소에 남아 자동 새로고침에도 유지된다 */}
      <form key={q} role="search" className="flex flex-wrap gap-2 mt-3">
        {schoolId && <input type="hidden" name="school" value={schoolId} />}
        {filter && <input type="hidden" name="f" value={filter.key} />}
        <input name="q" defaultValue={q} placeholder="학생 이름·학교·연락처·주문번호 (띄어쓰기로 여러 단어)" aria-label="검색어" className="flex-1 min-w-64 h-9 px-3 text-13 bg-white border border-gray-200 rounded-lg" />
        <Button type="submit" size="small" className="h-9! px-5!">검색</Button>
        {q && <Link href={link(filter?.key)} className={`${buttonClass("outline", "small")} h-9! inline-flex items-center`}>검색 지우기</Link>}
      </form>

      {/* 상태 칩: 기준이 두 개인 대기열(수령·택배)은 group으로 묶어 나눠 보여 준다. 고른 칩이 어떤 경우인지 아래에 한 줄로. */}
      {filters.length > 0 && (() => {
        const chip = (key: string | undefined, label: string, n: number, hint?: string) => {
          const active = key === filter?.key;
          return (
            <Link key={label} href={link(key)} title={hint} aria-current={active ? "page" : undefined}
              className={`px-3 py-1.5 rounded-full border text-13 whitespace-nowrap ${active ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"}`}>
              {label} <b className={active ? "" : "text-primary-600"}>{n}</b>
            </Link>
          );
        };
        const groups = [...new Set(filters.map((x) => x.group))];
        return (
          <div className="mt-3">
            <nav className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="상태">
              {chip(undefined, "전체", searched.length)}
              {groups.map((g) => (
                <div key={g ?? "-"} className="flex flex-wrap items-center gap-1.5">
                  {g && <span className="mr-0.5 text-12 font-semibold text-gray-500">{g}</span>}
                  {filters.filter((x) => x.group === g).map((x) => chip(x.key, x.label, searched.filter(x.test).length, x.hint))}
                </div>
              ))}
            </nav>
            {filter && <p className="mt-2 text-12 text-gray-600"><b>{filter.label}</b> · {filter.hint}</p>}
          </div>
        );
      })()}

      <p className="mt-4 mb-2 text-13 text-gray-600">{q || filter ? <>조건에 맞는 주문 <b>{matched.length}</b>건</> : <>전체 <b>{matched.length}</b>건</>}{pages > 1 && ` · ${page}/${pages} 페이지`}</p>
      <Table columns={columns} data={orders} getRowKey={(o) => o.id} emptyMessage={q || filter ? <>조건에 맞는 주문이 없습니다. <Link href={link()} className="font-semibold text-primary-600">조건 지우기</Link></> : `${queue.label} 대기 중인 주문이 없습니다.`} />
      <Pagination page={page} pages={pages} href={pageHref(`/admin/queue/${type}`, sp)} />
    </>
  );
}
