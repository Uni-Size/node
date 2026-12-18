import Link from "next/link";
import { Pagination, pageHref, paginate } from "@/components/pagination";
import { prisma } from "@/lib/prisma";
import { bySize, genderLabel, partLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { imageTypes } from "@/lib/schemas";
import { Badge, GenderBadge, SeasonBadge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton, ModalForm } from "@/components/api-form";
import { RouteDialog } from "@/components/route-dialog";
import { SizeChartEditor } from "@/components/size-chart-editor";
import { chartFor, formatSizeChart, type SizeRow } from "@/lib/size-chart";
import { ProductList, SchoolList } from "@/components/link-list";
import { Button, buttonClass } from "@/components/ui/Button";
import { staffPage } from "@/lib/auth";

export const dynamic = "force-dynamic";

const imageUrl = (p: { id: string; updatedAt: Date }) => `/api/patterns/${p.id}/image?v=${p.updatedAt.getTime()}`;

function Select({ name, label, options, value }: { name: string; label: string; options: Record<string, string>; value?: string }) {
  return (
    <label className="flex flex-col gap-2 text-15 text-gray-700">
      {label}
      <select name={name} required defaultValue={value ?? ""} className={selectClass}>
        <option value="">선택</option>
        {Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

type Search = { q?: string; season?: string; part?: string; gender?: string; chart?: string; page?: string };
const CHART_STATES = { own: "추천표 등록", fallback: "기본표 적용", none: "추천표 미등록" };
const input = "h-9 px-3 text-13 border border-gray-200 rounded-lg";

export default async function PatternsPage({ searchParams }: { searchParams: Promise<Search & { edit?: string }> }) {
  await staffPage();
  const { edit, ...params } = await searchParams;
  const [rows, alterationTypes] = await Promise.all([
    prisma.pattern.findMany({
      omit: { image: true },
      orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }],
      include: {
        products: { select: { id: true, name: true, skus: { select: { size: true } }, schools: { select: { school: { select: { id: true, name: true, year: true } } } } } },
        alterations: { select: { alterationTypeId: true, required: true, alterationType: { select: { name: true } } }, orderBy: { alterationType: { name: "asc" } } },
        sizes: { orderBy: { sortOrder: "asc" } },
      },
    }),
    prisma.alterationType.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { patterns: true } } } }),
  ]);
  // 사용 품목·사용 학교 칸이 같은 순서를 쓰도록 품목을 한 번 정렬해 둔다
  for (const p of rows) p.products.sort((a, b) => a.name.localeCompare(b.name, "ko"));
  // 이미지 바이트는 목록에서 빼고, 있는지만 본다.
  const withImage = new Set(rows.filter((p) => p.imageType).map((p) => p.id));
  const editing = rows.find((p) => p.id === edit);

  // 검색: 패턴이 수십 개뿐이라 다 불러와 서버에서 거른다. 검색어는 띄어쓰기로 나눠 모두 포함(이름·품목·학교·사이즈·수선).
  // ponytail: 패턴이 수천 개가 되면 Prisma where로 옮긴다.
  const sizesOf = (p: (typeof rows)[number]) => [...new Set(p.products.flatMap(({ skus }) => skus.map(({ size }) => size)))].sort(bySize);
  const chartOf = (p: (typeof rows)[number]) => chartFor<SizeRow>(p.sizes, sizesOf(p));
  const chartState = (p: (typeof rows)[number]) => p.sizes.length ? "own" : chartOf(p).fallback ? "fallback" : "none";
  const words = (params.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((p) => {
    if (params.season && p.season !== params.season) return false;
    if (params.part && p.part !== params.part) return false;
    if (params.gender && p.gender !== params.gender) return false;
    if (params.chart && chartState(p) !== params.chart) return false;
    const text = [p.name, seasonLabel[p.season], partLabel[p.part], genderLabel[p.gender], ...sizesOf(p),
      ...p.alterations.map((a) => a.alterationType.name), ...p.products.flatMap((pr) => [pr.name, ...pr.schools.map(({ school }) => school.name)])].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const filtered = Object.entries(params).filter(([k, v]) => k !== "page" && v).length;
  const { page, pages, slice } = paginate(params.page, shown.length);
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  const BASE = "/admin/catalog/patterns";
  const here = query.size ? `${BASE}?${query}` : BASE; // 수정 모달을 닫아도 검색 조건 유지
  const select = (name: keyof Search, label: string, options: Record<string, string>) => (
    <select name={name} defaultValue={params[name] ?? ""} aria-label={label} className={`${selectClass} w-auto!`}>
      <option value="">{label} 전체</option>
      {Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: "image", header: "이미지", render: (p) => withImage.has(p.id)
        ? <a href={imageUrl(p)} target="_blank" rel="noreferrer"><img src={imageUrl(p)} alt={`${p.name} 패턴`} className="w-12 h-12 object-cover rounded-md border border-gray-200" /></a>
        : <span className="grid place-items-center w-12 h-12 rounded-md bg-gray-100 text-11 text-gray-400">없음</span>,
    },
    { key: "name", header: "패턴", render: (p) => <b className="font-semibold">{p.name}</b> },
    { key: "part", header: "상하의", render: (p) => partLabel[p.part] },
    { key: "gender", header: "성별", render: (p) => <GenderBadge gender={p.gender} /> },
    { key: "season", header: "계절", render: (p) => <SeasonBadge season={p.season} /> },
    {
      key: "alterations", header: "수선", render: (p) => p.alterations.length === 0 ? <span className="text-gray-400">불가</span> : (
        <div className="flex flex-wrap gap-1">
          {p.alterations.map((a) => <Badge key={a.alterationTypeId} size="small" variant={a.required ? "info" : "default"}>{a.alterationType.name} {a.required ? "필수" : "선택"}</Badge>)}
        </div>
      ),
    },
    {
      key: "sizes", header: "사이즈", render: (p) => {
        const sizes = sizesOf(p);
        const first = sizes[0];
        const last = sizes.at(-1);
        const { rows, fallback } = chartOf(p);
        return (
          <div className="whitespace-nowrap">
            <div title={sizes.join(", ")}>
              {first === undefined ? "사이즈 없음" : first === last ? first : `${first} ~ ${last}`}
            </div>
            <small className={rows.length ? "text-gray-500" : "text-red-600"} title={formatSizeChart(rows)}>
              {p.sizes.length ? `추천표 ${p.sizes.length}개 사이즈` : fallback ? `기본표 적용 · ${fallback}` : "추천표 미등록"}
            </small>
          </div>
        );
      },
    },
    {
      // 패턴 하나를 여러 품목(학교별 상품)이 공유한다. 여기서 바꾼 내용이 미치는 품목을 상자로(2개 + '외 N').
      key: "products", header: "사용 품목", render: (p) => p.products.length === 0
        ? <Badge size="small" variant="default">미사용</Badge>
        : <ProductList ordered products={p.products} group={`pattern-${p.id}`} />,
    },
    {
      // 사용 품목과 같은 순서: 정렬된 품목을 따라 그 품목의 학교를 처음 나온 순서로
      key: "schools", header: "사용 학교", render: (p) => <SchoolList ordered group={`pattern-${p.id}`} schools={p.products.flatMap(({ schools }) => schools.map(({ school }) => school).sort((a, b) => a.name.localeCompare(b.name, "ko")))} />,
    },
    {
      key: "action", header: "관리", render: (p) => (
        <div className="flex items-start gap-3">
          <Link href={`${BASE}?${new URLSearchParams([...query, ["edit", p.id]])}`} scroll={false} aria-haspopup="dialog" className="text-12 text-primary-600 hover:underline">수정</Link>
          <DeleteButton url={`/api/patterns/${p.id}`} confirmText={`'${p.name}' 패턴을 삭제할까요?`} />
        </div>
      ),
    },
  ];

  // 패턴 추가(모달)·수정(?edit= 모달)이 같은 칸을 쓴다
  const fields = (p?: (typeof rows)[number]) => {
    const alt = new Map(p?.alterations.map((a) => [a.alterationTypeId, a.required ? "REQUIRED" : "OPTIONAL"]));
    const chart = p ? chartOf(p) : undefined;
    return (
      <>
        <Input name="name" label="패턴 이름" placeholder="A형 재킷" size="sm" defaultValue={p?.name} required fullWidth />
        <Select name="part" label="상하의" options={partLabel} value={p?.part} />
        <div className="grid grid-cols-2 gap-3">
          <Select name="gender" label="성별" options={genderLabel} value={p?.gender} />
          <Select name="season" label="계절" options={seasonLabel} value={p?.season} />
        </div>
        <label className="flex flex-col gap-2 text-15 text-gray-700">
          이미지 {p && withImage.has(p.id) && <span className="text-12 text-gray-500">새 파일을 고르면 교체됩니다.</span>}
          <input type="file" name="image" accept={imageTypes.join(",")} className="text-13 text-gray-700 file:mr-3 file:px-3 file:py-1.5 file:rounded-md file:border-0 file:bg-gray-100 file:text-12" />
          <span className="text-12 text-gray-500">PNG, JPG, WEBP · 2MB 이하</span>
        </label>
        {p && withImage.has(p.id) && (
          <label className="flex items-center gap-2 text-13 text-gray-700">
            <input type="checkbox" name="removeImage" className="w-4 h-4" /> 기존 이미지 삭제
          </label>
        )}
        <fieldset className="flex flex-col gap-2 text-13 text-gray-700">
          <legend className="mb-1 text-15">수선</legend>
          {alterationTypes.length === 0 ? (
            <p className="text-12 text-gray-500">위 &lsquo;수선 종류&rsquo; 버튼에서 먼저 수선을 추가해주세요.</p>
          ) : alterationTypes.map((t) => (
            <label key={t.id} className="flex items-center justify-between gap-3">
              {t.name}
              <select name={`alt-${t.id}`} defaultValue={alt.get(t.id) ?? ""} className={selectClass.replace("w-full", "w-28")}>
                <option value="">불가</option>
                <option value="OPTIONAL">선택</option>
                <option value="REQUIRED">필수</option>
              </select>
            </label>
          ))}
          <p className="text-12 text-gray-500">필수 수선은 주문 시 자동으로 수선 대기로 들어갑니다(예: 바지 기장).</p>
        </fieldset>
        <SizeChartEditor initial={chart?.rows ?? []} fallback={chart?.fallback} />
      </>
    );
  };

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">패턴 관리</h1>
          <p className="mt-1 text-13 text-gray-500">옷본(패턴)을 상의·하의, 성별, 계절별로 등록합니다. 패턴 하나를 여러 학교의 품목이 함께 씁니다.</p>
          <p className="mt-0.5 text-13 text-gray-500">여기서 바꾼 이미지·수선·추천 사이즈표는 이 패턴을 쓰는 품목 모두에 적용됩니다. 판매 사이즈·가격은 <Link href="/admin/catalog/products" className="text-primary-600 hover:underline">품목</Link>에서 관리합니다.</p>
        </div>
        <div className="flex gap-2">
          <ModalForm trigger="수선 종류" url="/api/alteration-types" title="수선 종류" submitLabel="추가">
            {alterationTypes.length > 0 && (
              <ul className="flex flex-col gap-1.5 text-13 text-gray-700">
                {alterationTypes.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-3">
                    <span>{t.name} <small className="text-gray-400">패턴 {t._count.patterns}개</small></span>
                    <DeleteButton url={`/api/alteration-types/${t.id}`} confirmText={`'${t.name}' 수선 종류를 삭제할까요?`} />
                  </li>
                ))}
              </ul>
            )}
            <Input name="name" label="새 수선 이름" placeholder="바지 기장" size="sm" required fullWidth autoFocus />
          </ModalForm>
          <ModalForm trigger="패턴 추가" url="/api/patterns" title="패턴 추가" submitLabel="추가" multipart>{fields()}</ModalForm>
        </div>
      </header>
      {/* GET 폼: 조건이 주소에 남는다. key: 초기화·뒤로 가기 때 입력칸을 새로 그린다 */}
      <form key={JSON.stringify({ ...params, page: undefined })} role="search" className="mt-7 p-4 bg-white border border-gray-200 rounded-xl flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <input name="q" defaultValue={params.q ?? ""} placeholder="패턴명·품목·학교·사이즈·수선 (띄어쓰기로 여러 단어)" aria-label="검색어" className={`${input} flex-1 min-w-64`} />
          <Button type="submit" size="small" className="h-9! px-5!">검색</Button>
          <Link href={BASE} aria-disabled={!filtered} className={`${buttonClass("outline", "small")} h-9! inline-flex items-center ${filtered ? "" : "pointer-events-none opacity-40"}`}>초기화</Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {select("season", "계절", seasonLabel)}
          {select("part", "상하의", partLabel)}
          {select("gender", "성별", genderLabel)}
          {select("chart", "추천표", CHART_STATES)}
        </div>
      </form>
      <section className="mt-4">
        <p className="mb-2 text-13 text-gray-600">{filtered ? `조건 ${filtered}개로 ` : ""}<b>{shown.length}</b>개 패턴{pages > 1 && ` · ${page}/${pages} 페이지`}</p>
        <Table columns={columns} data={slice(shown)} getRowKey={(p) => p.id}
          emptyMessage={filtered ? <>조건에 맞는 패턴이 없습니다. <Link href={BASE} className="font-semibold text-primary-600">초기화</Link></> : "등록된 패턴이 없습니다."} />
        <Pagination page={page} pages={pages} href={pageHref(BASE, params)} />
      </section>
      {editing && (
        <RouteDialog title="패턴 수정" closeHref={here}>
          <ApiForm key={editing.id} url={`/api/patterns/${editing.id}`} method="PATCH" title="패턴 수정" submitLabel="저장" cancelHref={here} redirectTo={here} multipart>
            {fields(editing)}
          </ApiForm>
        </RouteDialog>
      )}
    </>
  );
}
