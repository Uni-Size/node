import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { patternLabel } from "@/lib/presentation";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm } from "@/components/api-form";
import { ProductFields } from "@/components/product-fields";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const [products, patterns] = await Promise.all([prisma.product.findMany({
    orderBy: [{ category: "asc" }, { name: "asc" }],
    include: { pattern: { omit: { image: true } }, skus: { select: { size: true, inventory: { select: { onHand: true } } } }, _count: { select: { schools: true } } },
  }), prisma.pattern.findMany({ omit: { image: true }, orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }] })]);

  const columns: Column<(typeof products)[number]>[] = [
    { key: "name", header: "품목", render: (p) => <Link href={`/admin/catalog/products/${p.id}`} className="font-semibold text-primary-600 hover:underline">{p.name}</Link> },
    { key: "category", header: "분류", render: (p) => `${p.category} · ${p.itemType}` },
    { key: "pattern", header: "패턴", render: (p) => patternLabel(p.pattern) },
    { key: "sizes", header: "사이즈", render: (p) => p.skus.map((s) => s.size).join(", ") || <span className="text-gray-400">없음</span> },
    { key: "stock", header: "재고", align: "right", render: (p) => `${p.skus.reduce((sum, s) => sum + (s.inventory?.onHand ?? 0), 0)}개` },
    { key: "schools", header: "판매 학교", align: "right", render: (p) => `${p._count.schools}곳` },
  ];

  return (
    <>
      <header>
        <h1 className="text-20 sm:text-24 font-bold text-gray-900">품목 관리</h1>
        <p className="mt-1 text-13 text-gray-500">교복 품목과 사이즈를 등록합니다. 학교별 가격은 학교 관리에서 지정합니다.</p>
      </header>
      <section className="grid gap-4 mt-7 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <Table columns={columns} data={products} getRowKey={(p) => p.id} emptyMessage="등록된 품목이 없습니다." />
        <div className="self-start">
          <ApiForm url="/api/products" title="품목 추가" submitLabel="추가">
            <ProductFields patterns={patterns} />
          </ApiForm>
        </div>
      </section>
    </>
  );
}
