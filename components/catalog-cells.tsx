import Link from "next/link";
import type { GarmentPart, PatternGender } from "@prisma/client";
import { genderLabel, partLabel } from "@/lib/presentation";
import { GenderBadge } from "@/components/ui/Badge";
import { ProductList } from "@/components/link-list";

// 기준 정보 표(품목 목록·학교 상세·패턴 목록)에서 같이 쓰는 칸들. 계절·성별 배지는 components/ui/Badge.

// 품목 칸: 이름(품목 상세로) + 분류 · 종류. school을 주면 학교 맥락(?school=)을 넘긴다.
export function ProductCell({ product: p, school }: { product: { id: string; name: string; category: string; itemType: string }; school?: string }) {
  return (
    <>
      <Link href={`/admin/catalog/products/${p.id}${school ? `?school=${school}` : ""}`} className="font-semibold text-primary-600 hover:underline">{p.name}</Link>
      <small className="block text-11 text-gray-500">{p.category} · {p.itemType}</small>
    </>
  );
}

// 성별 칸: 배지. pattern을 주면(학교 상세의 주문 대상처럼) 패턴 성별과 다를 때만 패턴 값을 덧붙인다.
export function GenderCell({ gender, pattern }: { gender: PatternGender; pattern?: PatternGender }) {
  return (
    <span className="whitespace-nowrap">
      <GenderBadge gender={gender} />
      {pattern && pattern !== gender && <small className="block text-11 text-gray-500">패턴 {genderLabel[pattern]}</small>}
    </span>
  );
}

// 패턴 칸: 패턴 이름(패턴 수정으로), 부위(성별은 따로 칸), 같은 패턴을 쓰는 다른 품목 상자(2개 + '외 N').
// productId: 지금 줄의 품목(상자에서 뺀다). showSiblings=false면 상자를 숨긴다(이미 이 패턴으로 거른 목록 등).
// group: 같은 줄의 다른 목록(예: 판매 학교)과 드롭다운을 함께 열 때.
export function PatternCell({ pattern: p, productId, showSiblings = true, group }: {
  pattern: { id: string; name: string; part: GarmentPart; products: { id: string; name: string }[] };
  productId: string;
  showSiblings?: boolean;
  group?: string;
}) {
  const siblings = p.products.filter(({ id }) => id !== productId);
  return (
    <div className="flex flex-col items-center gap-1 whitespace-nowrap">
      <span>
        <Link href={`/admin/catalog/patterns?edit=${p.id}`} title={`${p.name} 패턴 수정`} className="hover:text-primary-600 hover:underline">{p.name}</Link>
        <small className="block text-11 text-gray-500">{partLabel[p.part]}</small>
      </span>
      {showSiblings && siblings.length > 0 && (
        <span className="flex flex-col items-center gap-0.5">
          <small className="text-11 text-gray-500">같은 패턴 품목</small>
          <ProductList products={siblings} group={group} />
        </span>
      )}
    </div>
  );
}
