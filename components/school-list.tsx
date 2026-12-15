import Link from "next/link";
import { LinkDropdown } from "@/components/link-dropdown";

type Item = { href: string; label: string };
type School = { id: string; name: string; year: number };

// 표의 링크 목록 칸: 2개까지 한 상자의 줄로 바로 보이고, 나머지는 같은 상자의 마지막 줄 '외 N' 드롭다운.
// group: 같은 값끼리 드롭다운이 함께 열린다(LinkDropdown 참고)
export function LinkList({ items, group }: { items: Item[]; group?: string }) {
  if (items.length === 0) return <span className="text-gray-400">-</span>;
  return (
    <div className="inline-flex flex-col min-w-36 whitespace-nowrap text-13 bg-white border border-gray-200 rounded-md has-[[aria-expanded=true]]:rounded-b-none divide-y divide-gray-100 overflow-hidden">
      {items.slice(0, 2).map((i) => <Link key={i.href} href={i.href} className="px-2 py-1 text-gray-800 hover:bg-gray-50 hover:text-primary-600">{i.label}</Link>)}
      {items.length > 2 && <LinkDropdown label={`외 ${items.length - 2}`} items={items.slice(2)} group={group} />}
    </div>
  );
}

// 학교 칸: 같은 학교는 한 번만(처음 나온 자리), 가나다순. ordered면 받은 순서를 그대로 둔다(옆 칸 순서에 맞출 때).
export function SchoolList({ schools, ordered = false, group }: { schools: School[]; ordered?: boolean; group?: string }) {
  const unique = [...new Map(schools.map((s) => [s.id, s])).values()];
  if (!ordered) unique.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  return <LinkList items={unique.map((s) => ({ href: `/admin/catalog/schools/${s.id}`, label: `${s.name}(${s.year})` }))} group={group} />;
}
