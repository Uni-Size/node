"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { lastListHref } from "@/lib/last-list";

// 상세 화면 제목 왼쪽 ← : 목록으로(검색·필터 그대로) 돌아간다. h1 안에 넣는다(h1은 flex items-center).
// back: 여러 화면에서 들어오는 상세(주문 상세 등)는 들어온 화면(검색·필터 포함)으로 되돌아간다.
// 새 탭에서 바로 연 경우(기록 없음)만 href로 간다.
// ponytail: history.length로 판단해 외부 사이트에서 상세로 바로 들어온 경우엔 밖으로 나간다. 문제 되면 앱 안 이동을 sessionStorage에 기록할 것.
export function BackLink({ href, label, back }: { href: string; label: string; back?: boolean }) {
  const router = useRouter();
  return (
    <Link href={href} aria-label={label} title={label}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return; // 새 탭·새 창으로 열기
        e.preventDefault();
        if (back && window.history.length > 1) router.back();
        else router.push(lastListHref(href));
      }}
      className="-ml-1.5 grid place-items-center size-8 shrink-0 rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900">
      <ArrowLeft className="size-5" />
    </Link>
  );
}
