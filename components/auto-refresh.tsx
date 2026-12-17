"use client";
import { useEffect, useRef, useTransition } from "react";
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
// renderedAt(서버가 그린 시각)을 주면, 뒤로 가기로 돌아와 예전에 받아 둔 화면이 다시 붙었을 때(2초 넘게 지난 화면) 바로 새로 받는다.
// 처음 들어올 때는 방금 그린 화면이라 다시 받지 않는다(접속기록이 두 번 쌓이지 않게).
// 화면이 붙을 때 한 번만 본다: 서버·PC 시계가 어긋나도 새로 받을 때마다 다시 받는 반복이 생기지 않게.
export function AutoRefresh({ seconds = 5, renderedAt }: { seconds?: number; renderedAt?: number }) {
  const router = useRouter();
  const firstRender = useRef(renderedAt);
  useEffect(() => {
    if (firstRender.current && Date.now() - firstRender.current > 2000) router.refresh();
  }, [router]);
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
