"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

// 찾으면 최근 주문 현황으로, 주문이 없으면 /order/new(입장 대기 또는 사이즈 선택)로 보낸다.
export function StudentLookupForm({ schools }: { schools: { id: string; name: string; year: number }[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const { studentId, orderId } = await postJson<{ studentId: string; orderId?: string }>("/api/students/lookup", Object.fromEntries(new FormData(e.currentTarget)));
      router.push(orderId ? `/order/${orderId}` : `/order/new?studentId=${studentId}`);
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 flex flex-col gap-4">
      <label className="text-15 text-gray-700">입학 학교
        <select name="schoolId" required defaultValue="" className="mt-2 w-full h-12.5 px-4 border border-gray-200 rounded-lg">
          <option value="">선택</option>
          {schools.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.year})</option>)}
        </select>
      </label>
      <Input name="name" label="학생 이름" required fullWidth />
      <Input name="birthDate" label="생년월일" type="date" required fullWidth />
      <Input name="guardianPhone" label="보호자 연락처" placeholder="010-0000-0000" required fullWidth />
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" size="large" disabled={loading}>{loading ? "찾는 중..." : "학생 찾기"}</Button>
    </form>
  );
}
