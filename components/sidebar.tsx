'use client';

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Box, ClipboardCheck, ClipboardList, CreditCard, School, Scissors, Settings, Shirt, Tag, TrendingUp, Truck, UserCheck, Users } from "lucide-react";
import { Brand } from "@/components/brand";
import { Badge } from "@/components/ui/Badge";
import { lastListHref, rememberList } from "@/lib/last-list";

// 메뉴는 쓰임새별로 묶는다. URL도 같은 묶음을 따른다(/admin/stock/…, /admin/catalog/…).
// 아직 화면이 없는 메뉴는 원본처럼 /admin으로 보내고, 활성 표시는 하지 않는다(soon).
type Item = { href: string; label: string; Icon: typeof BarChart3; soon?: boolean };
// keepSchool: 학교 필터(?school=)를 쓰는 묶음 — 메뉴를 옮겨 다녀도 고른 학교가 유지된다.
const groups: { title: string; keepSchool?: boolean; items: Item[] }[] = [
  { title: "운영", keepSchool: true, items: [
    { href: "/admin", label: "대시보드", Icon: BarChart3 },
    { href: "/admin/orders", label: "주문 관리", Icon: ClipboardList },
    { href: "/admin/orders/work", label: "수선·명찰", Icon: Shirt },
    { href: "/admin/students", label: "학생 관리", Icon: Users },
    { href: "/admin/report", label: "주문 리포트", Icon: TrendingUp },
    { href: "/admin/stock", label: "예약 현황", Icon: Box },
  ] },
  // 측정: 매장에서 오는 순서대로 처리하는 대기열이라 들어올 때는 늘 전체 학교(다른 화면에서 고른 학교를 이어 붙이지 않는다)
  { title: "측정", items: [
    { href: "/admin/admission", label: "입장 승인", Icon: UserCheck },
    // 스태프 처리 대기열(lib/staff-queue): 라벨이 사이드바 배지 키다
    { href: "/admin/queue/review", label: "주문 확인", Icon: ClipboardCheck },
    { href: "/admin/queue/payment", label: "결제 확인", Icon: CreditCard },
    { href: "/admin/queue/handover", label: "수령·택배", Icon: Truck },
  ] },
  { title: "기준 정보", items: [
    { href: "/admin/catalog/schools", label: "학교", Icon: School },
    { href: "/admin/catalog/products", label: "품목", Icon: Tag },
    { href: "/admin/catalog/patterns", label: "패턴", Icon: Scissors },
  ] },
];

// 현재 주소에 가장 길게 맞는 메뉴 하나만 활성(/admin/orders/work에서 '주문 관리'까지 켜지지 않게)
function activeHref(pathname: string) {
  const matches = groups.flatMap((g) => g.items).filter((i) => !i.soon && (pathname === i.href || (i.href !== "/admin" && pathname.startsWith(`${i.href}/`))));
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

// unisize-front AdminSidebar와 같은 모양: 연한 primary 패널, 활성 메뉴 gray-900 / 비활성 gray-300
const item = (active: boolean) =>
  `flex items-center gap-2.5 h-10 px-2.5 text-15 font-medium transition-colors duration-200 hover:text-gray-900 ${active ? "text-gray-900" : "text-gray-300"}`;

// badges: 메뉴 이름 → 처리 대기 건수(입장 대기 학생, 스태프 대기열)
export function Sidebar({ user, badges }: { user: { name: string; role: "ADMIN" | "STAFF" | "CUSTOMER" }; badges: Record<string, number> }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const active = activeHref(pathname);
  const school = params.get("school");
  // 메뉴에 있는 화면(목록)을 볼 때마다 주소를 기억한다 — 상세에서 돌아올 때 검색 조건을 되살린다(lib/last-list)
  useEffect(() => {
    if (pathname === active) rememberList(pathname, params.toString());
  }, [pathname, active, params]);
  return (
    <aside className="fixed top-2 bottom-2 left-0 w-50 hidden sm:flex print:hidden flex-col gap-6 pl-3 pr-2 py-5 bg-primary-050 border border-primary-100 rounded-r-lg shadow-sm">
      <Link href="/admin" className="px-2.5"><Brand small /></Link>
      <nav className="flex flex-col flex-1 gap-4 overflow-y-auto">
        {groups.map(({ title, keepSchool, items }) => (
          <div key={title}>
            <p className="px-2.5 mb-1 text-11 font-semibold text-gray-400">{title}</p>
            {items.map(({ href, label, Icon, soon }) => (
              <Link key={label} href={keepSchool && school && !soon ? `${href}?school=${encodeURIComponent(school)}` : href} aria-current={!soon && active === href ? "page" : undefined}
                onClick={(e) => {
                  // 상세에서 그 목록 메뉴를 누르면 보던 검색 조건으로. 목록에서 다시 누르면 조건을 비운다.
                  const to = lastListHref(href);
                  if (active !== href || pathname === href || to === href || e.metaKey || e.ctrlKey || e.shiftKey) return;
                  e.preventDefault();
                  router.push(to);
                }} className={item(!soon && active === href)}>
                <Icon className="w-4.5 h-4.5 shrink-0" />
                {label}
                {(badges[label] ?? 0) > 0 && <span className="ml-auto"><Badge variant="warning" size="small">{badges[label]}</Badge></span>}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-primary-100 pt-2">
        <Link href="/admin" className={item(false)}>
          <Settings className="w-4.5 h-4.5 shrink-0" /> 설정
        </Link>
        <form action="/api/auth/logout" method="post"><button className="w-full text-left px-2.5 h-9 text-12 text-gray-500 hover:text-gray-900">로그아웃</button></form>
        <div className="flex items-center gap-2.5 px-2.5 pt-3">
          <span className="grid place-items-center w-8 h-8 rounded-full bg-primary-100 text-primary-900 text-13 font-bold">{user.name.slice(0, 1)}</span>
          <div>
            <b className="block text-12 font-semibold text-gray-900">{user.name}</b>
            <small className="block text-11 text-gray-500">{user.role === "ADMIN" ? "최고 관리자" : "스태프"}</small>
          </div>
        </div>
      </div>
    </aside>
  );
}
