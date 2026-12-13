import Link from "next/link";
import { ArrowLeft } from "lucide-react";

// 상세 화면 제목 왼쪽 ← : 목록으로 돌아간다. h1 안에 넣는다(h1은 flex items-center).
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} aria-label={label} title={label} className="-ml-1.5 grid place-items-center size-8 shrink-0 rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900">
      <ArrowLeft className="size-5" />
    </Link>
  );
}
