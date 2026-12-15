import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Table, type Column } from "@/components/ui/Table";
import { Button, buttonClass } from "@/components/ui/Button";
import { SeasonBadge } from "@/components/ui/Badge";
import { staffPage } from "@/lib/auth";
import { Scissors } from "lucide-react";
import { byProduct, bySize, genderLabel, partLabel, patternLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { Pagination, pageHref, pageOf } from "@/components/pagination";
import { activeFilters, PRODUCT_STATUSES, productSearchWhere, type ProductSearch } from "@/lib/product-search";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;
const BASE = "/admin/catalog/products";
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const field = `${selectClass} w-auto!`;
const input = "h-9 px-3 text-13 border border-gray-200 rounded-lg";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<ProductSearch & { page?: string }> }) {
  await staffPage();
  const params = await searchParams;
  const [found, schools, kinds, patterns] = await Promise.all([
    prisma.product.findMany({
      where: productSearchWhere(params),
      select: {
        id: true, name: true, category: true, itemType: true,
        pattern: { select: { id: true, name: true, season: true, part: true, gender: true, _count: { select: { products: true } } } },
        skus: { select: { size: true } },
        schools: { select: { schoolId: true, price: true, supportedQty: true, gender: true, school: { select: { name: true, year: true } } } },
      },
    }),
    prisma.school.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id: true, name: true, year: true } }),
    prisma.product.findMany({ distinct: ["category", "itemType"], select: { category: true, itemType: true } }),
    prisma.pattern.findMany({ omit: { image: true, waistSizeChart: true }, orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }] }),
  ]);
  const pattern = patterns.find((p) => p.id === params.pattern);
  // ponytail: 매장 품목 순서(byProduct)는 DB로 못 정렬해서 걸린 품목을 다 불러와 정렬한 뒤 자른다. 품목이 수천 개가 되면 정렬 키를 컬럼으로 저장한다.
  const products = found.sort(byProduct);
  const pages = Math.max(1, Math.ceil(products.length / PAGE_SIZE));
  const page = pageOf(params.page, pages);
  const rows = products.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const filtered = activeFilters(params);
  const years = [...new Set(schools.map((s) => s.year))];
  const categories = [...new Set(kinds.map((k) => k.category))].sort();
  const itemTypes = [...new Set(kinds.filter((k) => !params.category || k.category === params.category).map((k) => k.itemType))].sort();

  type Row = (typeof rows)[number];
  const columns: Column<Row>[] = [
    { key: "name", header: "품목", render: (p) => <Link href={`${BASE}/${p.id}`} className="font-semibold text-primary-600 hover:underline">{p.name}</Link> },
    // 종류(바지·셔츠)는 품목 값, 패턴(반고무줄바지)은 여러 품목이 함께 쓰는 옷본. 이름이 같으면 한 번만 쓰고 가위 아이콘으로 패턴에 간다.
    { key: "kind", header: "종류 · 패턴", render: (p) => {
      const same = p.pattern.name === p.itemType;
      return (
        <span className="whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            <SeasonBadge season={p.pattern.season} />
            {p.itemType}
            <Link href={`/admin/catalog/patterns?edit=${p.pattern.id}`} title={`${p.pattern.name} 패턴 수정`} aria-label={same ? `${p.pattern.name} 패턴 수정` : undefined}
              className="inline-flex items-center gap-1 text-gray-500 hover:text-primary-600 hover:underline">
              <Scissors className="w-3.5 h-3.5 text-gray-400" />{!same && p.pattern.name}
            </Link>
          </span>
          <small className="block text-11 text-gray-500">{p.category} · {partLabel[p.pattern.part]} · {genderLabel[p.pattern.gender]}</small>
          {p.pattern._count.products > 1 && params.pattern !== p.pattern.id && (
            <Link href={`${BASE}?pattern=${p.pattern.id}`} className="block text-11 text-primary-600 hover:underline">같은 패턴 품목 {p.pattern._count.products}개</Link>
          )}
        </span>
      );
    } },
    { key: "skus", header: "사이즈", render: (p) => {
      if (!p.skus.length) return <span className="text-12 text-red-500">없음</span>;
      const sizes = p.skus.map((s) => s.size).sort(bySize);
      return <span className="whitespace-nowrap">{sizes.length}개<small className="block text-11 text-gray-500">{sizes[0]}{sizes.length > 1 && ` ~ ${sizes.at(-1)}`}</small></span>;
    } },
    { key: "schools", header: "판매 학교 · 가격 · 지원", render: (p) => p.schools.length === 0 ? <span className="text-12 text-gray-400">학교 미지정</span> : (
      <ul className="space-y-0.5">
        {p.schools.map((sp) => (
          <li key={sp.schoolId} className="whitespace-nowrap text-13">
            <Link href={`/admin/catalog/schools/${sp.schoolId}`} className="hover:underline">{sp.school.name}({sp.school.year})</Link>
            {" "}<b>{won(sp.price)}</b>
            <small className="ml-1 text-11 text-gray-500">{genderLabel[sp.gender]}{sp.supportedQty > 0 && ` · 지원 ${sp.supportedQty}개`}</small>
          </li>
        ))}
      </ul>
    ) },
  ];

  const select = (name: keyof ProductSearch, label: string, options: [string, string][]) => (
    <select name={name} defaultValue={params[name] ?? ""} aria-label={label} className={field}>
      <option value="">{label} 전체</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
  const entries = <T extends string>(labels: Record<T, string>) => Object.entries(labels) as [string, string][];

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">품목 관리</h1>
        <p className="mt-1 text-13 text-gray-500">학교에 판매하는 상품입니다. 이름·분류·판매 사이즈는 품목마다, 학교별 가격·지원 수량은 판매 학교에서 관리합니다.</p>
        <p className="mt-0.5 text-13 text-gray-500">옷본 이미지·수선·추천 사이즈표는 품목이 따르는 <Link href="/admin/catalog/patterns" className="text-primary-600 hover:underline">패턴</Link>에서 관리하며, 같은 패턴의 품목 모두에 적용됩니다.</p>
      </header>

      {/* GET 폼: 조건이 주소에 남아 새로고침·뒤로 가기·공유해도 유지된다. 검색하면 1페이지부터.
          key: 초기화·뒤로 가기는 클라이언트 이동이라 입력칸이 이전 값을 들고 있다 — 조건이 바뀌면 폼을 새로 그린다. */}
      <form key={JSON.stringify({ ...params, page: undefined })} role="search" className="mt-7 p-4 bg-white border border-gray-200 rounded-xl flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <input name="q" defaultValue={params.q ?? ""} placeholder="품목명·학교·사이즈·코드·가격 등 (띄어쓰기로 여러 단어)" aria-label="검색어" className={`${input} flex-1 min-w-64`} />
          <Button type="submit" size="small" className="h-9! px-5!">검색</Button>
          <Link href={BASE} aria-disabled={!filtered} className={`${buttonClass("outline", "small")} h-9! inline-flex items-center ${filtered ? "" : "pointer-events-none opacity-40"}`}>초기화</Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {select("school", "학교", schools.map((s) => [s.id, `${s.name} (${s.year})`]))}
          {select("year", "학년도", years.map((y) => [String(y), `${y}학년도`]))}
          {select("category", "분류", categories.map((c) => [c, c]))}
          {select("itemType", "종류", itemTypes.map((t) => [t, t]))}
          {select("pattern", "패턴", patterns.map((p) => [p.id, patternLabel(p)]))}
          {select("season", "계절", entries(seasonLabel))}
          {select("part", "부위", entries(partLabel))}
          {select("gender", "성별", entries(genderLabel))}
          {select("status", "상태", entries(PRODUCT_STATUSES))}
          <span className="flex items-center gap-1 text-13 text-gray-600">
            가격
            <input name="min" type="number" min={0} step={100} defaultValue={params.min ?? ""} placeholder="최소" aria-label="최소 가격" className={`${input} w-28`} />
            ~
            <input name="max" type="number" min={0} step={100} defaultValue={params.max ?? ""} placeholder="최대" aria-label="최대 가격" className={`${input} w-28`} />
          </span>
        </div>
      </form>

      {pattern && (
        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3 text-13 text-gray-700 bg-primary-050 border border-primary-100 rounded-xl">
          <Scissors className="w-4 h-4 text-primary-600" />
          <b>{patternLabel(pattern)}</b> 패턴을 쓰는 품목입니다. 이 패턴의 이미지·수선·추천 사이즈표를 바꾸면 아래 품목 모두에 적용됩니다.
          <Link href={`/admin/catalog/patterns?edit=${pattern.id}`} className="ml-auto font-semibold text-primary-600 hover:underline">패턴 수정</Link>
        </p>
      )}

      <section className="mt-4">
        <p className="mb-2 text-13 text-gray-600">
          {filtered ? `조건 ${filtered}개로 ` : ""}<b>{products.length}</b>개 품목{products.length > PAGE_SIZE && ` · ${page}/${pages} 페이지`}
        </p>
        <Table columns={columns} data={rows} getRowKey={(p) => p.id}
          emptyMessage={filtered ? <>조건에 맞는 품목이 없습니다. <Link href={BASE} className="font-semibold text-primary-600">초기화</Link></> : "등록된 품목이 없습니다."} />
        <Pagination page={page} pages={pages} href={pageHref(BASE, params)} />
      </section>
    </>
  );
}
