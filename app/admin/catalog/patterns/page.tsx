import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { genderLabel, partLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { imageTypes } from "@/lib/schemas";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";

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
  const rows = await prisma.pattern.findMany({
    omit: { image: true },
    orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }],
    include: { products: { select: { id: true, name: true }, orderBy: { name: "asc" } } },
  });
  // 이미지 바이트는 목록에서 빼고, 있는지만 본다.
  const withImage = new Set(rows.filter((p) => p.imageType).map((p) => p.id));
  const editing = rows.find((p) => p.id === edit);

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
      key: "products", header: "사용 품목", render: (p) => p.products.length === 0 ? <span className="text-gray-400">없음</span> : p.products.map((product, i) => (
        <span key={product.id}>{i > 0 && ", "}<Link href={`/admin/catalog/products/${product.id}`} className="text-primary-600 hover:underline">{product.name}</Link></span>
      )),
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
        <div className="self-start">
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
          </ApiForm>
        </div>
      </section>
    </>
  );
}
