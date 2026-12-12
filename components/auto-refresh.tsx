"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// 서버 화면을 주기적으로 다시 그린다(입장 승인 대기 등). 입력 중인 폼 상태는 유지된다.
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
