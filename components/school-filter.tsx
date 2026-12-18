"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { selectClass } from "@/lib/presentation";

// 고르면 바로 ?school= 을 바꿔 이동한다. 다른 쿼리(탭 등)는 유지.
export function SchoolFilter({ schools, value }: { schools: { id: string; name: string; year: number }[]; value?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function change(id: string) {
    const next = new URLSearchParams(params);
    next.delete("page"); // 학교가 바뀌면 목록이 달라지니 1페이지부터
    if (id) next.set("school", id);
    else next.delete("school");
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <label className="flex items-center gap-2 text-13 text-gray-700 whitespace-nowrap">
      학교
      {/* key: 서버가 새 값으로 다시 그리면 선택값도 맞춘다 */}
      <select key={value ?? ""} defaultValue={value ?? ""} onChange={(e) => change(e.target.value)} className={`${selectClass} w-64!`} aria-label="학교 필터">
        <option value="">전체 학교 ({schools.length}곳)</option>
        {schools.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.year})</option>)}
      </select>
    </label>
  );
}
