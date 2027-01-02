"use client";
import Link from "next/link";
import { ORDER_TAB_COOKIE } from "@/lib/presentation";

// 주문 상세 담당별 탭. 탭 전환은 기록을 쌓지 않는다(replace) — 뒤로 가기가 탭이 아니라 들어온 화면으로 가게. 직원마다 맡은 단계가 달라, 마지막으로 연 탭을 쿠키에 기억해 다음 주문도 그 탭으로 연다.
export function OrderTabs({ tabs, active }: { tabs: { key: string; label: string; count?: string | number | null }[]; active: string }) {
  return (
    <nav className="flex gap-1 mt-6 border-b border-gray-200 overflow-x-auto print:hidden" aria-label="담당">
      {tabs.map((t) => (
        <Link key={t.key} href={`?tab=${t.key}`} scroll={false} replace aria-current={t.key === active ? "page" : undefined}
          onClick={() => { document.cookie = `${ORDER_TAB_COOKIE}=${t.key}; path=/admin; max-age=31536000; samesite=lax`; }}
          className={`px-4 py-2.5 -mb-px border-b-2 text-14 whitespace-nowrap ${t.key === active ? "border-primary-900 font-semibold text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"}`}>
          {t.label}
          {t.count ? <span className={`ml-1.5 px-1.5 rounded-full text-11 ${t.key === active ? "bg-primary-900 text-white" : "bg-gray-100 text-gray-600"}`}>{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
