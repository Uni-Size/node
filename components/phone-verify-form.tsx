"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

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
    run("/api/auth/sms/verify", { phone, code: new FormData(e.currentTarget).get("code") }, () => router.refresh());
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
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" size="large" disabled={loading}>{loading ? "확인 중..." : sent ? "인증 확인" : "인증번호 받기"}</Button>
      {sent && <button type="button" onClick={send} disabled={loading} className="text-13 text-gray-500 underline">인증번호 다시 받기</button>}
    </form>
  );
}
