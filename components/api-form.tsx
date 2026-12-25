"use client";
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { lastListHref } from "@/lib/last-list";
import { Button, buttonClass } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { ModalActions, ModalDialog, openModal, useModalClose } from "@/components/ui/ModalDialog";
import { LOCKED_TITLE, useEditLocked } from "@/components/edit-lock";

// 어드민 카드형 폼. 필드는 children으로 받고, FormData를 그대로 JSON으로 보낸다.
// 성공하면 redirectTo가 있으면 이동, 없으면 폼을 비운다. 파일 칸이 있으면 multipart를 켠다.
// onDone·onCancel: 모달 안에서 쓸 때(ModalForm) 저장 후·취소 시 모달을 닫는다.
export function ApiForm({ url, method = "POST", title, submitLabel, cancelHref, redirectTo, multipart = false, onDone, onCancel, children }: {
  url: string; method?: "POST" | "PATCH"; title: string; submitLabel: string; cancelHref?: string; redirectTo?: string; multipart?: boolean; onDone?: () => void; onCancel?: () => void; children: React.ReactNode;
}) {
  const router = useRouter();
  const closeModal = useModalClose();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setLoading(true);
    setError("");
    try {
      const data = new FormData(form);
      await postJson(url, multipart ? data : Object.fromEntries(data), method);
      if (redirectTo) router.push(redirectTo);
      else form.reset();
      router.refresh();
      onDone?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className={`flex flex-col gap-3 ${closeModal ? "" : "rounded-xl border border-gray-200 bg-white p-5"}`}>
      {!closeModal && <h2 className="text-16 font-semibold text-gray-900">{title}</h2>}
      {children}
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <ModalActions>
        {(closeModal || onCancel) && <Button type="button" variant="outline" size="small" onClick={closeModal ?? onCancel}>취소</Button>}
        {cancelHref && !closeModal && <Link href={cancelHref} className={buttonClass("outline", "small")}>취소</Link>}
        <Button type="submit" size="small" disabled={loading}>{loading ? "저장 중..." : submitLabel}</Button>
      </ModalActions>
    </form>
  );
}

// 버튼을 누르면 ApiForm을 모달(<dialog>)로 연다. 저장하거나 취소하면 닫힌다(Esc·바깥 클릭도 닫힘).
export function ModalForm({ trigger, ...form }: Omit<Parameters<typeof ApiForm>[0], "onDone" | "onCancel"> & { trigger: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saved = useRef(false);
  const close = () => dialog.current?.close();
  // 저장 없이 닫히면(취소·Esc·바깥 클릭) 고치다 만 값을 버린다
  const closed = () => { if (!saved.current) dialog.current?.querySelector("form")?.reset(); saved.current = false; };
  return (
    <>
      <button type="button" onClick={() => openModal(dialog.current)} aria-haspopup="dialog" className={buttonClass("outline", "small")}>{trigger}</button>
      <ModalDialog dialogRef={dialog} title={form.title} onClose={closed}>
        <ApiForm {...form} onDone={() => { saved.current = true; close(); }} />
      </ModalDialog>
    </>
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
      if (redirectTo) router.push(lastListHref(redirectTo));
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
// lockable: 품목 추가·수정 중에는 막는다(결제·준비 완료 — components/edit-lock).
export function ApiButton({ url, body, label, variant = "primary", lockable = false }: { url: string; body?: unknown; label: string; variant?: "primary" | "muted"; lockable?: boolean }) {
  const router = useRouter();
  const locked = useEditLocked() && lockable;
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
      <button type="button" onClick={run} disabled={busy || locked} title={locked ? LOCKED_TITLE : undefined}
        className={variant === "primary" ? "px-2.5 py-1.5 rounded-md bg-primary-900 text-white text-12 whitespace-nowrap disabled:opacity-50" : "text-12 text-gray-500 hover:underline disabled:opacity-50"}>
        {busy ? "처리 중" : label}
      </button>
      {error && <ErrorMessage compact>{error}</ErrorMessage>}
    </div>
  );
}
