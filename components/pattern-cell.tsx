import Link from "next/link";
import { Scissors } from "lucide-react";
import type { GarmentPart, PatternGender, Season } from "@prisma/client";
import { SeasonBadge } from "@/components/ui/Badge";
import { genderLabel, partLabel } from "@/lib/presentation";

// 품목 표의 '종류 · 패턴' 칸. 종류(바지·셔츠)는 품목 값, 패턴(반고무줄바지)은 여러 품목이 함께 쓰는 옷본.
// 이름이 같으면 종류 이름이 곧 패턴 링크, 다를 때만 가위 칩으로 패턴 이름을 따로 보여 준다(다른 줄이 눈에 띄게). shared: 같은 패턴 품목 수(2개 이상이면 그 목록 링크).
export function ProductKind({ product: p, shared }: {
  product: { category: string; itemType: string; pattern: { id: string; name: string; season: Season; part: GarmentPart; gender: PatternGender } };
  shared?: number;
}) {
  const same = p.pattern.name === p.itemType;
  const href = `/admin/catalog/patterns?edit=${p.pattern.id}`;
  return (
    <span className="whitespace-nowrap">
      <span className="inline-flex items-center gap-1.5">
        <SeasonBadge season={p.pattern.season} />
        {same ? (
          <Link href={href} title={`${p.pattern.name} 패턴 수정`} className="hover:text-primary-600 hover:underline">{p.itemType}</Link>
        ) : (
          <>
            {p.itemType}
            <Link href={href} title={`${p.pattern.name} 패턴 수정`}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 text-12 text-gray-700 bg-white border border-gray-300 rounded-md hover:border-primary-600 hover:text-primary-600">
              <Scissors className="w-3 h-3" />{p.pattern.name}
            </Link>
          </>
        )}
      </span>
      <small className="block text-11 text-gray-500">{p.category} · {partLabel[p.pattern.part]} · {genderLabel[p.pattern.gender]}</small>
      {shared !== undefined && shared > 1 && (
        <Link href={`/admin/catalog/products?pattern=${p.pattern.id}`} className="block text-11 text-primary-600 hover:underline">같은 패턴 품목 {shared}개</Link>
      )}
    </span>
  );
}
