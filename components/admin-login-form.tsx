"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

export function AdminLoginForm({ defaults, next = "/admin" }: { defaults?: { loginId: string; password: string }; next?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // JS가 붙기 전에 누르면 브라우저가 폼을 기본(GET)으로 보내 아이디·비밀번호가 주소창·로그에 찍힌다.
  // 그래서 준비될 때까지 버튼을 막고, 혹시 제출돼도 method="post"라 URL에는 안 남는다.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setLoading(true);
    const data = new FormData(event.currentTarget);
    try { await postJson("/api/auth/login", { loginId: data.get("loginId"), password: data.get("password") }); }
    catch (e) { setLoading(false); return setError((e as Error).message); }
    router.replace(next); router.refresh();
  }
  return <form method="post" onSubmit={submit} className="mt-7 flex flex-col gap-4"><label className="text-14 text-gray-700">아이디<input className="mt-2 w-full h-12 px-4 border border-gray-200 rounded-lg" name="loginId" defaultValue={defaults?.loginId} autoComplete="username" required/></label><label className="text-14 text-gray-700">비밀번호<input className="mt-2 w-full h-12 px-4 border border-gray-200 rounded-lg" name="password" type="password" defaultValue={defaults?.password} autoComplete="current-password" minLength={8} required/></label>{error&&<ErrorMessage>{error}</ErrorMessage>}<button className="h-12 rounded-lg bg-primary-900 text-white disabled:opacity-50" disabled={!ready || loading}>{loading?"로그인 중...":"로그인"}</button></form>;
}
