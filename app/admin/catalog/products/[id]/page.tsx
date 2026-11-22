import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { bySize, patternLabel } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ApiForm, DeleteButton } from "@/components/api-form";
import { ProductFields } from "@/components/product-fields";

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [product, patterns] = await Promise.all([prisma.product.findUnique({
    where: { id },
    include: {
      skus: { include: { inventory: true } },
      pattern: { omit: { image: true } },
      schools: { include: { school: { select: { id: true, name: true, year: true } } } },
    },
  }), prisma.pattern.findMany({ omit: { image: true }, orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }] })]);
  if (!product) notFound();

  // DB 문자열 정렬은 "100"이 "85"보다 앞이라 숫자 우선으로 다시 정렬
  const skus = product.skus.toSorted((a, b) => bySize(a.size, b.size));
  const stock = skus.reduce((t, s) => ({ onHand: t.onHand + (s.inventory?.onHand ?? 0), reserved: t.reserved + (s.inventory?.reserved ?? 0) }), { onHand: 0, reserved: 0 });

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
          <h2 className="flex items-baseline gap-2 mb-3 text-16 font-semibold text-gray-900">
            사이즈·재고
            {skus.length > 0 && <small className="text-12 font-normal text-gray-500">{skus.length}개 사이즈 · 가용 {stock.onHand - stock.reserved} (보유 {stock.onHand} / 예약 {stock.reserved})</small>}
          </h2>
          {skus.length === 0 ? (
            <p className="p-12 text-center text-14 text-gray-500 bg-white rounded-xl border border-gray-200">등록된 사이즈가 없습니다. 사이즈가 없으면 주문 화면에서 고를 수 없습니다.</p>
          ) : (
            // 사이즈가 10~20개라 한 줄씩 늘어놓는 표 대신 카드 격자로 한 화면에 담는다
            <ul className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]">
              {skus.map((s) => {
                const onHand = s.inventory?.onHand ?? 0;
                const reserved = s.inventory?.reserved ?? 0;
                return (
                  <li key={s.id} className={`p-3 rounded-lg border ${onHand - reserved <= 0 ? "bg-yellow-050 border-yellow-200" : "bg-white border-gray-200"}`}>
                    <div className="flex items-start justify-between gap-1">
                      <b className="text-16 font-bold text-gray-900">{s.size}</b>
                      <DeleteButton url={`/api/skus/${s.id}`} confirmText={`${product.name} ${s.size} 사이즈를 삭제할까요?`} />
                    </div>
                    <p className="mt-1 text-12 text-gray-500">가용 <b className={`text-18 ${onHand - reserved <= 0 ? "text-yellow-700" : "text-gray-900"}`}>{onHand - reserved}</b></p>
                    <p className="text-11 text-gray-500">보유 {onHand} · 예약 {reserved}</p>
                    <p className="mt-1 text-11 text-gray-400 truncate" title={s.code}>{s.code}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-4 self-start">
          <ApiForm url={`/api/products/${id}/skus`} title="사이즈 추가" submitLabel="추가">
            <div className="grid grid-cols-2 gap-3">
              <Input name="size" label="사이즈" placeholder="85, 90, 95" size="sm" required fullWidth />
              <Input name="onHand" label="초기 재고" type="number" min={0} defaultValue={0} size="sm" required fullWidth />
            </div>
            <p className="-mt-1 text-12 text-gray-500">쉼표나 띄어쓰기로 여러 사이즈를 한 번에 추가합니다. 초기 재고는 사이즈마다 같은 수량으로 들어갑니다.</p>
            <Input name="code" label="SKU 코드 (선택, 사이즈 하나일 때)" placeholder="비우면 자동 생성" size="sm" fullWidth />
          </ApiForm>
          <ApiForm url={`/api/products/${id}`} method="PATCH" title="품목 정보 수정" submitLabel="저장" redirectTo={`/admin/catalog/products/${id}`}>
            <ProductFields product={product} patterns={patterns} />
          </ApiForm>
        </div>
      </section>
    </>
  );
}
