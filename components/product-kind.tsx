import Link from "next/link";
import { Scissors } from "lucide-react";
import type { GarmentPart, PatternGender, Season } from "@prisma/client";
import { SeasonBadge } from "@/components/ui/Badge";
import { genderLabel, partLabel } from "@/lib/presentation";

// 품목 표의 '종류 · 패턴' 칸. 종류(바지·셔츠)는 품목 값, 패턴(반고무줄바지)은 여러 품목이 함께 쓰는 옷본.
// 이름이 같으면 한 번만 쓰고 가위 아이콘으로 패턴에 간다. shared: 같은 패턴 품목 수(2개 이상이면 그 목록 링크).
export function ProductKind({ product: p, shared }: {
  product: { category: string; itemType: string; pattern: { id: string; name: string; season: Season; part: GarmentPart; gender: PatternGender } };
  shared?: number;
}) {
  const same = p.pattern.name === p.itemType;
  return (
    <span className="whitespace-nowrap">
      <span className="inline-flex items-center gap-1.5">
        <SeasonBadge season={p.pattern.season} />
        {p.itemType}
        <Link href={`/admin/catalog/patterns?edit=${p.pattern.id}`} title={`${p.pattern.name} 패턴 수정`} aria-label={same ? `${p.pattern.name} 패턴 수정` : undefined}
          className="inline-flex items-center gap-1 text-gray-500 hover:text-primary-600 hover:underline">
          <Scissors className="w-3.5 h-3.5 text-gray-400" />{!same && p.pattern.name}
        </Link>
      </span>
      <small className="block text-11 text-gray-500">{p.category} · {partLabel[p.pattern.part]} · {genderLabel[p.pattern.gender]}</small>
      {shared !== undefined && shared > 1 && (
        <Link href={`/admin/catalog/products?pattern=${p.pattern.id}`} className="block text-11 text-primary-600 hover:underline">같은 패턴 품목 {shared}개</Link>
      )}
    </span>
  );
}
