"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { Button, buttonClass } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

// 어드민 카드형 폼. 필드는 children으로 받고, FormData를 그대로 JSON으로 보낸다.
// 성공하면 redirectTo가 있으면 이동, 없으면 폼을 비운다. 파일 칸이 있으면 multipart를 켠다.
// 응답에 notice가 있으면 폼 아래에 보여준다(일괄 입고 결과 등).
export function ApiForm({ url, method = "POST", title, submitLabel, cancelHref, redirectTo, multipart = false, children }: {
  url: string; method?: "POST" | "PATCH"; title: string; submitLabel: string; cancelHref?: string; redirectTo?: string; multipart?: boolean; children: React.ReactNode;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const data = new FormData(form);
      const result = await postJson<{ notice?: string } | null>(url, multipart ? data : Object.fromEntries(data), method);
      setNotice(result?.notice ?? "");
      if (redirectTo) router.push(redirectTo);
      else form.reset();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 p-5 bg-white border border-gray-200 rounded-xl">
      <h2 className="text-16 font-semibold text-gray-900">{title}</h2>
      {children}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      {notice && <p role="status" className="text-13 text-green-700">{notice}</p>}
      <div className="flex gap-2">
        {cancelHref && <Link href={cancelHref} className={buttonClass("outline", "small", "h-9! flex-1")}>취소</Link>}
        <Button type="submit" size="small" disabled={loading} className="h-9! flex-1">{loading ? "저장 중..." : submitLabel}</Button>
      </div>
    </form>
  );
}

export function DeleteButton({ url, confirmText, redirectTo, label = "삭제" }: { url: string; confirmText: string; redirectTo?: string; label?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (!window.confirm(confirmText)) return;
    setLoading(true);
    setError("");
    try {
      await postJson(url, undefined, "DELETE");
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    // flex-col: 버튼을 부모 줄 높이(표 칸 20px) 밖으로 빼서 옆 링크(수정 등)와 같은 높이에 맞춘다
    <div className="flex flex-col items-start">
      <button type="button" onClick={remove} disabled={loading} className="text-12 text-error hover:underline disabled:opacity-50">{loading ? "삭제 중" : label}</button>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}


// 버튼 하나로 API 한 번 호출 후 화면 새로고침(품목 준비 완료 등). 새 데이터가 올 때까지 "처리 중" 유지.
export function ApiButton({ url, body, label, variant = "primary" }: { url: string; body?: unknown; label: string; variant?: "primary" | "muted" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  async function run() {
    setSaving(true);
    setError("");
    try {
      await postJson(url, body);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col items-start">
      <button type="button" onClick={run} disabled={busy}
        className={variant === "primary" ? "px-2.5 py-1.5 rounded-md bg-primary-900 text-white text-12 whitespace-nowrap disabled:opacity-50" : "text-12 text-gray-500 hover:underline disabled:opacity-50"}>
        {busy ? "처리 중" : label}
      </button>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
