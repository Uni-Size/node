import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { bySize, genderLabel, partLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { imageTypes } from "@/lib/schemas";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";
import { formatSizeChart } from "@/lib/size-chart";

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

export default async function PatternsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const [rows, alterationTypes] = await Promise.all([
    prisma.pattern.findMany({
      omit: { image: true },
      orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }],
      include: {
        products: { select: { id: true, name: true, skus: { select: { size: true } } }, orderBy: { name: "asc" } },
        alterations: { select: { alterationTypeId: true, required: true, alterationType: { select: { name: true } } }, orderBy: { alterationType: { name: "asc" } } },
        sizes: { orderBy: { sortOrder: "asc" } },
      },
    }),
    prisma.alterationType.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { patterns: true } } } }),
  ]);
  // 이미지 바이트는 목록에서 빼고, 있는지만 본다.
  const withImage = new Set(rows.filter((p) => p.imageType).map((p) => p.id));
  const editing = rows.find((p) => p.id === edit);
  const editingAlt = new Map(editing?.alterations.map((a) => [a.alterationTypeId, a.required ? "REQUIRED" : "OPTIONAL"]));

  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: "image", header: "이미지", render: (p) => withImage.has(p.id)
        ? <a href={imageUrl(p)} target="_blank" rel="noreferrer"><img src={imageUrl(p)} alt={`${p.name} 패턴`} className="w-12 h-12 object-cover rounded-md border border-gray-200" /></a>
        : <span className="grid place-items-center w-12 h-12 rounded-md bg-gray-100 text-11 text-gray-400">없음</span>,
    },
    { key: "name", header: "패턴", render: (p) => <b className="font-semibold">{p.name}</b> },
    { key: "part", header: "상하의", render: (p) => partLabel[p.part] },
    { key: "gender", header: "성별", render: (p) => genderLabel[p.gender] },
    { key: "season", header: "계절", render: (p) => <Badge size="small" variant={p.season === "WINTER" ? "info" : "warning"}>{seasonLabel[p.season]}</Badge> },
    {
      key: "alterations", header: "수선", render: (p) => p.alterations.length === 0 ? <span className="text-gray-400">불가</span> : (
        <div className="flex flex-wrap gap-1">
          {p.alterations.map((a) => <Badge key={a.alterationTypeId} size="small" variant={a.required ? "info" : "default"}>{a.alterationType.name} {a.required ? "필수" : "선택"}</Badge>)}
        </div>
      ),
    },
    {
      key: "sizes", header: "사이즈", render: (p) => {
        const sizes = [...new Set(p.products.flatMap(({ skus }) => skus.map(({ size }) => size)))].sort(bySize);
        const first = sizes[0];
        const last = sizes.at(-1);
        return (
          <div className="whitespace-nowrap">
            <div title={sizes.join(", ")}>
              판매 {first === undefined ? "사이즈 없음" : first === last ? first : `${first} ~ ${last} (${sizes.length}개)`}
            </div>
            <small className="text-gray-500" title={formatSizeChart(p.sizes)}>
              {p.sizes.length ? `추천표 ${p.sizes.length}개` : "추천표 미등록"}
            </small>
          </div>
        );
      },
    },
    {
      key: "products", header: "사용 품목", render: (p) => p.products.length === 0 ? <span className="text-gray-400">없음</span> : (
        // 호버 또는 클릭(focus)으로 펼침 — 테이블이 overflow-x-auto라 absolute 팝업 대신 셀 안에서 펼침
        <div tabIndex={0} className="group cursor-pointer whitespace-nowrap outline-none">
          <span className="text-primary-600">{p.products.length}개 ▾</span>
          <ul className="mt-1 hidden space-y-0.5 group-hover:block group-focus-within:block">
            {p.products.map((product) => (
              <li key={product.id}><Link href={`/admin/catalog/products/${product.id}`} className="text-primary-600 hover:underline">{product.name}</Link></li>
            ))}
          </ul>
        </div>
      ),
    },
    {
      key: "action", header: "관리", render: (p) => (
        <div className="flex items-start gap-3">
          <Link href={`/admin/catalog/patterns?edit=${p.id}`} className="text-12 text-primary-600 hover:underline">수정</Link>
          <DeleteButton url={`/api/patterns/${p.id}`} confirmText={`'${p.name}' 패턴을 삭제할까요?`} />
        </div>
      ),
    },
  ];

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">패턴 관리</h1>
        <p className="mt-1 text-13 text-gray-500">옷본(패턴)을 상의·하의, 성별, 계절별로 등록합니다. 품목을 만들 때 여기서 등록한 패턴을 고릅니다.</p>
      </header>
      <section className="grid gap-4 mt-7 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <Table columns={columns} data={rows} getRowKey={(p) => p.id} emptyMessage="등록된 패턴이 없습니다." />
        <div className="flex flex-col gap-4 self-start">
          <ApiForm
            key={editing?.id ?? "new"}
            url={editing ? `/api/patterns/${editing.id}` : "/api/patterns"}
            method={editing ? "PATCH" : "POST"}
            title={editing ? "패턴 수정" : "패턴 추가"}
            submitLabel={editing ? "저장" : "추가"}
            cancelHref={editing && "/admin/catalog/patterns"}
            redirectTo={editing && "/admin/catalog/patterns"}
            multipart
          >
            <Input name="name" label="패턴 이름" placeholder="A형 재킷" size="sm" defaultValue={editing?.name} required fullWidth />
            <Select name="part" label="상하의" options={partLabel} value={editing?.part} />
            <div className="grid grid-cols-2 gap-3">
              <Select name="gender" label="성별" options={genderLabel} value={editing?.gender} />
              <Select name="season" label="계절" options={seasonLabel} value={editing?.season} />
            </div>
            <label className="flex flex-col gap-2 text-15 text-gray-700">
              이미지 {editing && withImage.has(editing.id) && <span className="text-12 text-gray-500">새 파일을 고르면 교체됩니다.</span>}
              <input type="file" name="image" accept={imageTypes.join(",")} className="text-13 text-gray-700 file:mr-3 file:px-3 file:py-1.5 file:rounded-md file:border-0 file:bg-gray-100 file:text-12" />
              <span className="text-12 text-gray-500">PNG, JPG, WEBP · 2MB 이하</span>
            </label>
            {editing && withImage.has(editing.id) && (
              <label className="flex items-center gap-2 text-13 text-gray-700">
                <input type="checkbox" name="removeImage" className="w-4 h-4" /> 기존 이미지 삭제
              </label>
            )}
            <fieldset className="flex flex-col gap-2 text-13 text-gray-700">
              <legend className="mb-1 text-15">수선</legend>
              {alterationTypes.length === 0 ? (
                <p className="text-12 text-gray-500">아래 &lsquo;수선 종류&rsquo;에서 먼저 수선을 추가해주세요.</p>
              ) : alterationTypes.map((t) => (
                <label key={t.id} className="flex items-center justify-between gap-3">
                  {t.name}
                  <select name={`alt-${t.id}`} defaultValue={editingAlt.get(t.id) ?? ""} className={selectClass.replace("w-full", "w-28")}>
                    <option value="">불가</option>
                    <option value="OPTIONAL">선택</option>
                    <option value="REQUIRED">필수</option>
                  </select>
                </label>
              ))}
              <p className="text-12 text-gray-500">필수 수선은 주문 시 자동으로 수선 대기로 들어갑니다(예: 바지 기장).</p>
            </fieldset>
            <label className="flex flex-col gap-2 text-15 text-gray-700">
              추천 사이즈표 <span className="text-12 text-gray-500">학생 키·몸무게로 주문 화면에서 사이즈를 추천합니다.</span>
              <textarea name="sizeChart" rows={6} defaultValue={editing ? formatSizeChart(editing.sizes) : ""} placeholder={"95 150-160 40-50\n100 160-170 50-60\n105 170-180"}
                className="px-2.5 py-2 text-13 font-mono text-gray-700 border border-gray-200 rounded-lg focus:outline-none focus:border-gray-400" />
              <span className="text-12 text-gray-500">한 줄에 한 사이즈, 작은 사이즈부터: <b>사이즈 키(cm) 몸무게(kg)</b>. 몸무게는 생략 가능, 엑셀에서 복사해 붙여도 됩니다. 사이즈 이름은 품목 사이즈와 같아야 추천됩니다.</span>
            </label>
          </ApiForm>

          <ApiForm url="/api/alteration-types" title="수선 종류" submitLabel="추가">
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
            <Input name="name" label="새 수선 이름" placeholder="바지 기장" size="sm" required fullWidth />
          </ApiForm>
        </div>
      </section>
    </>
  );
}
