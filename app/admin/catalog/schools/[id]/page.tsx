import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { selectClass } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";

export const dynamic = "force-dynamic";

export default async function SchoolDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const [{ id }, { edit }] = await Promise.all([params, searchParams]);
  const [school, allProducts] = await Promise.all([
    prisma.school.findUnique({
      where: { id },
      include: { products: { include: { product: { include: { _count: { select: { skus: true } } } } }, orderBy: { product: { name: "asc" } } } },
    }),
    prisma.product.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, category: true } }),
  ]);
  if (!school) notFound();

  const here = `/admin/catalog/schools/${id}`;
  const editing = school.products.find((sp) => sp.productId === edit);
  const linked = new Set(school.products.map((sp) => sp.productId));
  const addable = allProducts.filter((p) => !linked.has(p.id));

  const columns: Column<(typeof school.products)[number]>[] = [
    { key: "name", header: "품목", render: (sp) => <Link href={`/admin/catalog/products/${sp.productId}`} className="font-semibold text-primary-600 hover:underline">{sp.product.name}</Link> },
    { key: "category", header: "분류", render: (sp) => `${sp.product.category} · ${sp.product.itemType}` },
    { key: "skus", header: "사이즈", align: "right", render: (sp) => `${sp.product._count.skus}개` },
    { key: "price", header: "가격", align: "right", render: (sp) => `${sp.price.toLocaleString("ko-KR")}원` },
    { key: "required", header: "필수", render: (sp) => (sp.isRequired ? <Badge size="small" variant="info">필수</Badge> : <span className="text-gray-400">선택</span>) },
    {
      key: "action", header: "관리", render: (sp) => (
        <div className="flex items-start gap-3">
          <Link href={`${here}?edit=${sp.productId}`} className="text-12 text-primary-600 hover:underline">수정</Link>
          <DeleteButton url={`/api/schools/${id}/products/${sp.productId}`} confirmText={`'${sp.product.name}'을(를) 이 학교 판매 목록에서 뺄까요? 품목과 재고는 그대로 남습니다.`} label="빼기" />
        </div>
      ),
    },
  ];

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">{school.name} <small className="text-14 font-medium text-gray-500">{school.year}</small></h1>
          <p className="mt-1 text-13 text-gray-500">이 학교 학생이 주문 화면에서 보는 품목과 가격입니다. 가격 변경은 이후 주문부터 적용됩니다.</p>
        </div>
        <Link href="/admin/catalog/schools" className={buttonClass("outline", "small")}>학교 목록</Link>
      </header>
      <section className="grid gap-4 mt-7 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <Table columns={columns} data={school.products} getRowKey={(sp) => sp.productId} emptyMessage="판매할 품목이 없습니다. 오른쪽에서 추가해주세요." />
        <div className="self-start">
          {editing || addable.length > 0 ? (
            <ApiForm
              key={editing?.productId ?? "new"}
              url={`/api/schools/${id}/products`}
              title={editing ? `${editing.product.name} 수정` : "판매 품목 추가"}
              submitLabel={editing ? "저장" : "추가"}
              cancelHref={editing && here}
              redirectTo={editing && here}
            >
              {editing ? (
                <input type="hidden" name="productId" value={editing.productId} />
              ) : (
                <label className="flex flex-col gap-2 text-15 text-gray-700">
                  품목
                  <select name="productId" required className={selectClass}>
                    <option value="">선택</option>
                    {addable.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.category})</option>)}
                  </select>
                </label>
              )}
              <Input name="price" label="가격(원)" type="number" min={0} step={100} size="sm" defaultValue={editing?.price} required fullWidth />
              <label className="flex items-center gap-2 text-13 text-gray-700">
                <input type="checkbox" name="isRequired" defaultChecked={editing?.isRequired} className="w-4 h-4" /> 필수 품목 (주문 시 반드시 선택)
              </label>
            </ApiForm>
          ) : (
            <p className="p-5 bg-white border border-gray-200 rounded-xl text-13 text-gray-500">
              추가할 수 있는 품목이 없습니다. <Link href="/admin/catalog/products" className="font-semibold text-primary-600">품목 관리</Link>에서 먼저 품목을 만들어주세요.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
