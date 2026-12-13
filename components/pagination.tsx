import Link from "next/link";

// 목록 아래 페이지 번호(이전 · 1 2 3 · 다음). href(n): 지금 검색 조건을 유지한 n페이지 주소.
// ponytail: 번호를 전부 늘어놓는다. 페이지가 수십 개를 넘으면 현재 페이지 주변만 보이게 줄인다.
export function Pagination({ page, pages, href }: { page: number; pages: number; href: (n: number) => string }) {
  if (pages <= 1) return null;
  const step = "px-3 py-1.5 rounded-md border border-gray-200 hover:bg-gray-050";
  return (
    <nav aria-label="페이지" className="mt-4 flex flex-wrap justify-center gap-1 text-13">
      {page > 1 && <Link href={href(page - 1)} className={step}>이전</Link>}
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <Link key={n} href={href(n)} aria-current={n === page ? "page" : undefined}
          className={`min-w-9 px-2 py-1.5 rounded-md border text-center ${n === page ? "border-primary-900 bg-primary-900 text-white font-semibold" : "border-gray-200 hover:bg-gray-050"}`}>{n}</Link>
      ))}
      {page < pages && <Link href={href(page + 1)} className={step}>다음</Link>}
    </nav>
  );
}

// 검색 조건을 유지한 페이지 주소. 1페이지는 page를 뺀다.
export function pageHref(base: string, params: Record<string, string | undefined>) {
  return (n: number) => {
    const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => e[0] !== "page" && !!e[1]));
    if (n > 1) q.set("page", String(n));
    return q.size ? `${base}?${q}` : base;
  };
}

// ?page= 를 1..pages 범위의 숫자로
export const pageOf = (raw: string | undefined, pages: number) => Math.min(Math.max(1, pages), Math.max(1, Number.parseInt(raw ?? "1", 10) || 1));
