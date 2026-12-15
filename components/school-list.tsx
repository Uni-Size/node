import Link from "next/link";
import { LinkDropdown } from "@/components/link-dropdown";

type School = { id: string; name: string; year: number };

// 표의 학교 칸: 가나다순 2곳까지 바로 보이고, 나머지는 '외 N' 드롭다운. 같은 학교가 여러 번 와도 한 번만.
export function SchoolList({ schools: all }: { schools: School[] }) {
  const schools = [...new Map(all.map((s) => [s.id, s])).values()].sort((a, b) => a.name.localeCompare(b.name, "ko"));
  if (schools.length === 0) return <span className="text-gray-400">-</span>;
  const link = (s: School) => ({ href: `/admin/catalog/schools/${s.id}`, label: `${s.name}(${s.year})` });
  return (
    <div className="flex flex-col items-start gap-0.5 whitespace-nowrap text-13">
      {schools.slice(0, 2).map((s) => <Link key={s.id} href={link(s).href} className="hover:text-primary-600 hover:underline">{link(s).label}</Link>)}
      {schools.length > 2 && <LinkDropdown label={`외 ${schools.length - 2}`} items={schools.slice(2).map(link)} />}
    </div>
  );
}
