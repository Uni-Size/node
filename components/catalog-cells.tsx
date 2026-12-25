import Link from "next/link";
import type { GarmentPart, PatternGender } from "@prisma/client";
import { genderLabel, partLabel } from "@/lib/presentation";
import { GenderBadge } from "@/components/ui/Badge";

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

// 패턴 칸: '부위 / 패턴 이름'(이름은 패턴 수정으로, 성별은 따로 칸). 같은 패턴을 쓰는 품목은 패턴 목록에서 본다.
export function PatternCell({ pattern: p }: { pattern: { id: string; name: string; part: GarmentPart } }) {
  return (
    <span className="whitespace-nowrap text-13">
      <span className="text-gray-500">{partLabel[p.part]} / </span>
      <Link href={`/admin/catalog/patterns?edit=${p.id}`} title={`${p.name} 패턴 수정`} className="hover:text-primary-600 hover:underline">{p.name}</Link>
    </span>
  );
}
