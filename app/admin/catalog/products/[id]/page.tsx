import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { patternLabel } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";
import { ProductFields } from "@/components/product-fields";

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [product, patterns] = await Promise.all([prisma.product.findUnique({
    where: { id },
    include: {
      skus: { include: { inventory: true }, orderBy: { size: "asc" } },
      pattern: { omit: { image: true } },
      schools: { include: { school: { select: { id: true, name: true, year: true } } } },
    },
  }), prisma.pattern.findMany({ omit: { image: true }, orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }] })]);
  if (!product) notFound();

  const columns: Column<(typeof product.skus)[number]>[] = [
    { key: "size", header: "사이즈", render: (s) => <b className="font-semibold">{s.size}</b> },
    { key: "code", header: "SKU 코드", render: (s) => <span className="text-gray-500">{s.code}</span> },
    { key: "onHand", header: "보유", align: "right", render: (s) => s.inventory?.onHand ?? 0 },
    { key: "reserved", header: "예약", align: "right", render: (s) => s.inventory?.reserved ?? 0 },
    { key: "available", header: "가용", align: "right", render: (s) => (s.inventory?.onHand ?? 0) - (s.inventory?.reserved ?? 0) },
    { key: "action", header: "관리", render: (s) => <DeleteButton url={`/api/skus/${s.id}`} confirmText={`${product.name} ${s.size} 사이즈를 삭제할까요?`} /> },
  ];

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-20 sm:text-24 font-bold text-gray-900">{product.name} <small className="text-14 font-medium text-gray-500">{patternLabel(product.pattern)}</small></h1>
          <p className="mt-1 text-13 text-gray-500">
            판매 학교:{" "}
            {product.schools.length === 0 ? "없음" : product.schools.map((sp, i) => (
              <span key={sp.schoolId}>{i > 0 && ", "}<Link href={`/admin/catalog/schools/${sp.schoolId}`} className="text-primary-600 hover:underline">{sp.school.name}({sp.school.year}) {sp.price.toLocaleString("ko-KR")}원</Link></span>
            ))}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <DeleteButton url={`/api/products/${id}`} confirmText={`'${product.name}' 품목을 삭제할까요?`} redirectTo="/admin/catalog/products" label="품목 삭제" />
          <Link href="/admin/catalog/products" className={buttonClass("outline", "small")}>품목 목록</Link>
        </div>
      </header>
      <section className="grid gap-4 mt-7 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div>
          <h2 className="mb-3 text-16 font-semibold text-gray-900">사이즈·재고</h2>
          <Table columns={columns} data={product.skus} getRowKey={(s) => s.id} emptyMessage="등록된 사이즈가 없습니다. 사이즈가 없으면 주문 화면에서 고를 수 없습니다." />
        </div>
        <div className="flex flex-col gap-4 self-start">
          <ApiForm url={`/api/products/${id}/skus`} title="사이즈 추가" submitLabel="추가">
            <div className="grid grid-cols-2 gap-3">
              <Input name="size" label="사이즈" placeholder="95" size="sm" required fullWidth />
              <Input name="onHand" label="초기 재고" type="number" min={0} defaultValue={0} size="sm" required fullWidth />
            </div>
            <Input name="code" label="SKU 코드 (선택)" placeholder="비우면 자동 생성" size="sm" fullWidth />
          </ApiForm>
          <ApiForm url={`/api/products/${id}`} method="PATCH" title="품목 정보 수정" submitLabel="저장" redirectTo={`/admin/catalog/products/${id}`}>
            <ProductFields product={product} patterns={patterns} />
          </ApiForm>
        </div>
      </section>
    </>
  );
}
