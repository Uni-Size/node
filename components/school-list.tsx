import Link from "next/link";
import { LinkDropdown } from "@/components/link-dropdown";

type School = { id: string; name: string; year: number };

// 표의 학교 칸: 가나다순 2곳까지 바로 보이고, 나머지는 '외 N' 드롭다운. 같은 학교가 여러 번 와도 한 번만.
export function SchoolList({ schools: all }: { schools: School[] }) {
  const schools = [...new Map(all.map((s) => [s.id, s])).values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  if (schools.length === 0) return <span className="text-gray-400">-</span>;
  const link = (s: School) => ({ href: `/admin/catalog/schools/${s.id}`, label: `${s.name}(${s.year})` });
  return (
    // 보이는 학교와 '외 N'을 한 상자의 줄로 묶는다
    <div className="inline-flex flex-col min-w-36 whitespace-nowrap text-13 bg-white border border-gray-200 rounded-md divide-y divide-gray-100 overflow-hidden">
      {schools.slice(0, 2).map((s) => <Link key={s.id} href={link(s).href} className="px-2 py-1 text-gray-800 hover:bg-gray-50 hover:text-primary-600">{link(s).label}</Link>)}
      {schools.length > 2 && <LinkDropdown label={`외 ${schools.length - 2}`} items={schools.slice(2).map(link)}
        buttonClassName="flex items-center justify-between gap-1 px-2 py-1 text-12 text-gray-500 hover:bg-gray-50 hover:text-gray-900" />}
    </div>
  );
}
