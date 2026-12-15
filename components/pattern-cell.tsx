import Link from "next/link";
import type { GarmentPart } from "@prisma/client";
import { partLabel } from "@/lib/presentation";
import { LinkList } from "@/components/school-list";

// 품목 표의 '패턴' 칸: 패턴 이름(패턴 수정으로), 부위(성별은 따로 칸), 같은 패턴을 쓰는 다른 품목 상자(2개 + '외 N').
// productId: 지금 줄의 품목(상자에서 뺀다). showSiblings=false면 상자를 숨긴다(이미 이 패턴으로 거른 목록 등).
// group: 같은 줄의 다른 목록(예: 판매 학교)과 드롭다운을 함께 열 때
export function PatternCell({ pattern: p, productId, showSiblings = true, group }: {
  pattern: { id: string; name: string; part: GarmentPart; products: { id: string; name: string }[] };
  productId: string;
  showSiblings?: boolean;
  group?: string;
}) {
  const siblings = p.products.filter(({ id }) => id !== productId).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return (
    <div className="flex flex-col items-center gap-1 whitespace-nowrap">
      <span>
        <Link href={`/admin/catalog/patterns?edit=${p.id}`} title={`${p.name} 패턴 수정`} className="hover:text-primary-600 hover:underline">{p.name}</Link>
        <small className="block text-11 text-gray-500">{partLabel[p.part]}</small>
      </span>
      {showSiblings && siblings.length > 0 && (
        <span className="flex flex-col items-center gap-0.5">
          <small className="text-11 text-gray-500">같은 패턴 품목</small>
          <LinkList items={siblings.map(({ id, name }) => ({ href: `/admin/catalog/products/${id}`, label: name }))} group={group} />
        </span>
      )}
    </div>
  );
}
