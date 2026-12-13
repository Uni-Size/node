"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { consentNotice } from "@/lib/privacy";

// 학부모 휴대폰 인증: 번호 입력 → 인증번호 받기 → 6자리 입력 → 확인되면 화면을 새로 그려 학생 목록을 보여 준다.
export function PhoneVerifyForm() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function run(url: string, body: object, after: () => void) {
    setLoading(true); setError("");
    try { await postJson(url, body); after(); } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }
  const send = () => run("/api/auth/sms/send", { phone }, () => setSent(true));
  function verify(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!sent) return send();
    run("/api/auth/sms/verify", { phone, code: new FormData(e.currentTarget).get("code"), agreed: true }, () => router.refresh());
  }
  return (
    <form onSubmit={verify} className="mt-7 flex flex-col gap-4">
      <Input name="phone" label="학부모 휴대폰 번호" type="tel" inputMode="numeric" autoComplete="tel" placeholder="010-0000-0000" value={phone} onChange={(e) => setPhone(e.target.value)} readOnly={sent} required fullWidth />
      {sent && (
        <>
          <Input name="code" label="인증번호 6자리" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" required fullWidth autoFocus />
          <button type="button" onClick={() => { setSent(false); setError(""); }} className="self-start text-13 text-gray-500 underline">번호 다시 입력</button>
        </>
      )}
      {/* 필수 동의: 체크해야 폼이 제출된다(required). 서버도 agreed를 확인한다. */}
      <div className="rounded-lg border border-gray-200 p-4 text-13 text-gray-700">
        <label className="flex items-start gap-2 font-semibold text-gray-900">
          <input type="checkbox" name="agreed" required className="mt-0.5 size-4 shrink-0" />
          <span>[필수] 개인정보 수집·이용에 동의하며, 만 14세 미만 자녀의 법정대리인으로서 자녀의 개인정보 제공에 동의합니다.</span>
        </label>
        <details className="mt-3">
          <summary className="cursor-pointer text-gray-500 underline">자세히 보기</summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            <dt className="text-gray-500">수집 항목</dt><dd>{consentNotice.items}</dd>
            <dt className="text-gray-500">이용 목적</dt><dd>{consentNotice.purpose}</dd>
            <dt className="text-gray-500">보유 기간</dt><dd>{consentNotice.retention}</dd>
            <dt className="text-gray-500">거부 권리</dt><dd>{consentNotice.refusal}</dd>
          </dl>
          <a href="/privacy" target="_blank" className="mt-2 inline-block text-primary-500 underline">개인정보 처리방침 전문</a>
        </details>
      </div>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" size="large" disabled={loading}>{loading ? "확인 중..." : sent ? "인증 확인" : "인증번호 받기"}</Button>
      {sent && <button type="button" onClick={send} disabled={loading} className="text-13 text-gray-500 underline">인증번호 다시 받기</button>}
    </form>
  );
}
