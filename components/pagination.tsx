import Link from "next/link";

// 목록 아래 페이지 번호(이전 · 1 … 4 5 [6] 7 8 … 30 · 다음). href(n): 지금 검색 조건을 유지한 n페이지 주소.
// 페이지가 하나여도 [1]을 보여 준다(목록이 여기서 끝임을 알 수 있게).
export function Pagination({ page, pages, href }: { page: number; pages: number; href: (n: number) => string }) {
  const step = "px-3 py-1.5 rounded-md border border-gray-200 hover:bg-gray-050";
  return (
    <nav aria-label="페이지" className="mt-4 flex flex-wrap justify-center gap-1 text-13">
      {page > 1 && <Link href={href(page - 1)} className={step}>이전</Link>}
      {pageWindow(page, pages).map((n, i) => n === null
        ? <span key={`gap-${i}`} aria-hidden className="min-w-9 px-2 py-1.5 text-center text-gray-400">…</span>
        : <Link key={n} href={href(n)} aria-current={n === page ? "page" : undefined}
            className={`min-w-9 px-2 py-1.5 rounded-md border text-center ${n === page ? "border-primary-900 bg-primary-900 text-white font-semibold" : "border-gray-200 hover:bg-gray-050"}`}>{n}</Link>)}
      {page < pages && <Link href={href(page + 1)} className={step}>다음</Link>}
    </nav>
  );
}

// 보여 줄 페이지 번호: 처음·끝과 현재 페이지 앞뒤 2개. 건너뛴 자리는 null(…). 하나만 건너뛰면 … 대신 그 번호를 그대로 둔다.
export function pageWindow(page: number, pages: number): (number | null)[] {
  const keep = new Set([1, pages, ...[-2, -1, 0, 1, 2].map((d) => page + d)].filter((n) => n >= 1 && n <= pages));
  const out: (number | null)[] = [];
  for (const n of [...keep].sort((a, b) => a - b)) {
    const prev = out.at(-1);
    if (typeof prev === "number" && n - prev === 2) out.push(n - 1);
    else if (typeof prev === "number" && n - prev > 2) out.push(null);
    out.push(n);
  }
  return out;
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

// 목록 한 페이지: 전체 개수로 페이지 수를 정하고 ?page= 를 그 안으로 맞춘다. skip은 DB 조회(skip/take)에, slice는 메모리 목록에.
export const PAGE_SIZE = 20;
export function paginate(raw: string | undefined, total: number, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = pageOf(raw, pages);
  return { page, pages, skip: (page - 1) * size, take: size, slice: <T,>(rows: T[]) => rows.slice((page - 1) * size, page * size) };
}
