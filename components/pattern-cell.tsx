import Link from "next/link";
import type { GarmentPart } from "@prisma/client";
import { partLabel } from "@/lib/presentation";

// 품목 표의 '패턴' 칸: 패턴 이름(패턴 수정으로), 부위(성별은 따로 칸), 같은 패턴 품목 수(2개 이상이면 그 목록 링크).
export function PatternCell({ pattern: p, shared }: {
  pattern: { id: string; name: string; part: GarmentPart };
  shared?: number;
}) {
  return (
    <span className="whitespace-nowrap">
      <Link href={`/admin/catalog/patterns?edit=${p.id}`} title={`${p.name} 패턴 수정`} className="hover:text-primary-600 hover:underline">{p.name}</Link>
      <small className="block text-11 text-gray-500">{partLabel[p.part]}</small>
      {shared !== undefined && shared > 1 && (
        <Link href={`/admin/catalog/products?pattern=${p.id}`} className="block text-11 text-primary-600 hover:underline">같은 패턴 품목 {shared}개</Link>
      )}
    </span>
  );
}
