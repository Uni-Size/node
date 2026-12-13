"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";

// 눌렀을 때만 서버 데이터를 다시 받아 그린다(페이지 새로고침 없이). 검색어·필터 등 화면 상태는 유지된다.
export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button type="button" variant="outline" size="small" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      {pending ? "불러오는 중…" : "새로고침"}
    </Button>
  );
}

// 서버 화면을 주기적으로 다시 그린다(입장 승인 대기 등). 입력 중인 폼 상태는 유지된다.
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
