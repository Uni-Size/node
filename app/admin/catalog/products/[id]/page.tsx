import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { bySize, patternLabel } from "@/lib/presentation";
import { Input } from "@/components/ui/Input";
import { DeleteButton, ModalForm } from "@/components/api-form";
import { ProductFields } from "@/components/product-fields";
import { staffPage } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ school?: string }>;
}) {
  await staffPage();
  const [{ id }, { school }] = await Promise.all([params, searchParams]);
  const [product, patterns] = await Promise.all([prisma.product.findUnique({
    where: { id },
    include: {
      skus: true,
      pattern: { omit: { image: true }, include: { sizes: { select: { size: true } } } },
      schools: { include: { school: { select: { id: true, name: true, year: true } } } },
    },
  }), prisma.pattern.findMany({ omit: { image: true }, orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }] })]);
  if (!product) notFound();
  const fromSchool = product.schools.find(({ schoolId }) => schoolId === school);
  const listHref = fromSchool ? `/admin/catalog/schools/${fromSchool.schoolId}` : "/admin/catalog/products";
  const detailHref = `/admin/catalog/products/${id}${fromSchool ? `?school=${fromSchool.schoolId}` : ""}`;

  // DB 문자열 정렬은 "100"이 "85"보다 앞이라 숫자 우선으로 다시 정렬
  const skus = product.skus.toSorted((a, b) => bySize(a.size, b.size));
  const recommendationSizes = new Set(product.pattern.sizes.map(({ size }) => size));
  const recommendationCount = new Set(skus.filter(({ size }) => recommendationSizes.has(size)).map(({ size }) => size)).size;

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-x-2 text-20 sm:text-24 font-bold text-gray-900">
            <Link href={listHref} aria-label={fromSchool ? "이 학교 품목 목록" : "품목 목록"} title={fromSchool ? "이 학교 품목 목록" : "품목 목록"} className="-ml-1.5 grid place-items-center size-8 rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900"><ArrowLeft className="size-5" /></Link>
            {product.name} <small className="text-14 font-medium text-gray-500">{patternLabel(product.pattern)}</small></h1>
          <p className="mt-1 text-13 text-gray-500">
            판매 학교:{" "}
            {product.schools.length === 0 ? "없음" : product.schools.map((sp, i) => (
              <span key={sp.schoolId}>{i > 0 && ", "}<Link href={`/admin/catalog/schools/${sp.schoolId}`} className="text-primary-600 hover:underline">{sp.school.name}({sp.school.year}) {sp.price.toLocaleString("ko-KR")}원</Link></span>
            ))}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <ModalForm trigger="품목 정보 수정" url={`/api/products/${id}`} method="PATCH" title="품목 정보 수정" submitLabel="저장" redirectTo={detailHref}>
            {product.schools.length > 1 && <p className="text-12 text-gray-500">품목 정보와 판매 사이즈는 연결된 {product.schools.length}개 학교에서 공통으로 사용합니다.</p>}
            <ProductFields product={product} patterns={patterns} />
          </ModalForm>
          {!fromSchool && <DeleteButton url={`/api/products/${id}`} confirmText={`'${product.name}' 품목을 삭제할까요?`} redirectTo={listHref} label="품목 삭제" />}
        </div>
      </header>
      <section className="mt-7">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="flex items-baseline gap-2 text-16 font-semibold text-gray-900">
              판매 사이즈
              {skus.length > 0 && <small className="text-12 font-normal text-gray-500">{skus.length}개 사이즈</small>}
            </h2>
            <ModalForm trigger="사이즈 추가" url={`/api/products/${id}/skus`} title="사이즈 추가" submitLabel="추가">
              <Input name="size" label="사이즈" placeholder="85, 90, 95" size="sm" required fullWidth />
              <p className="-mt-1 text-12 text-gray-500">쉼표나 띄어쓰기로 여러 사이즈를 한 번에 추가합니다.</p>
            </ModalForm>
          </div>
          <p className="-mt-1 mb-3 text-12 text-gray-500">
            <Link href={`/admin/catalog/patterns?edit=${product.patternId}`} className="text-primary-600 hover:underline">패턴 추천 사이즈표</Link>
            {" · "}{recommendationCount > 0 ? `적용 가능한 판매 사이즈 ${recommendationCount}개` :
              recommendationSizes.size > 0 ? "일치하는 판매 사이즈 없음" : "미등록"}
          </p>
          {skus.length === 0 ? (
            <p className="p-12 text-center text-14 text-gray-500 bg-white rounded-xl border border-gray-200">등록된 사이즈가 없습니다. 사이즈가 없으면 주문 화면에서 고를 수 없습니다.</p>
          ) : (
            // 사이즈가 10~20개라 한 줄씩 늘어놓는 표 대신 카드 격자로 한 화면에 담는다
            <ul className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))]">
              {skus.map((s) => (
                  <li key={s.id} className="p-3 rounded-lg border bg-white border-gray-200">
                    <div className="flex items-start justify-between gap-1">
                      <b className="text-16 font-bold text-gray-900">{s.size}</b>
                      <DeleteButton url={`/api/skus/${s.id}`} confirmText={`${product.name} ${s.size} 사이즈를 삭제할까요?`} />
                    </div>
                    <p className="mt-1 text-11 text-gray-400 truncate" title={s.code}>{s.code}</p>
                  </li>
              ))}
            </ul>
          )}
      </section>
    </>
  );
}
