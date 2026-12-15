import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { bySize, patternLabel } from "@/lib/presentation";
import { chartFor, normSize } from "@/lib/size-chart";
import { Scissors } from "lucide-react";
import { Badge, SeasonBadge } from "@/components/ui/Badge";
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
      pattern: { omit: { image: true }, include: {
        sizes: { select: { size: true } },
        alterations: { select: { alterationTypeId: true, required: true, alterationType: { select: { name: true } } }, orderBy: { alterationType: { name: "asc" } } },
        _count: { select: { products: true } },
      } },
      schools: { include: { school: { select: { id: true, name: true, year: true } } } },
    },
  }), prisma.pattern.findMany({ omit: { image: true }, orderBy: [{ name: "asc" }, { part: "asc" }, { gender: "asc" }, { season: "asc" }] })]);
  if (!product) notFound();
  const fromSchool = product.schools.find(({ schoolId }) => schoolId === school);
  const listHref = fromSchool ? `/admin/catalog/schools/${fromSchool.schoolId}` : "/admin/catalog/products";
  const detailHref = `/admin/catalog/products/${id}${fromSchool ? `?school=${fromSchool.schoolId}` : ""}`;

  // DB 문자열 정렬은 "100"이 "85"보다 앞이라 숫자 우선으로 다시 정렬
  const skus = product.skus.toSorted((a, b) => bySize(a.size, b.size));
  const { rows: chart, fallback } = chartFor(product.pattern.sizes, skus.map(({ size }) => size));
  const recommendationSizes = new Set(chart.map(({ size }) => normSize(size)));
  const recommendationCount = new Set(skus.filter(({ size }) => recommendationSizes.has(normSize(size))).map(({ size }) => size)).size;
  const { pattern } = product;
  const recommendation = recommendationCount > 0 ? `키·몸무게 기준${fallback ? ` (기본표 · ${fallback})` : ""} · 판매 사이즈 ${recommendationCount}개에 적용` : undefined;

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-x-2 text-20 sm:text-24 font-bold text-gray-900">
            <BackLink href={listHref} label={fromSchool ? "이 학교 품목 목록" : "품목 목록"} />
            {product.name} <SeasonBadge season={product.pattern.season} /> <small className="text-14 font-medium text-gray-500">{product.category} · {product.itemType}</small></h1>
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
      {/* 패턴에서 물려받는 값: 여기서는 보기만 하고 수정은 패턴 화면에서. 공유 품목 수로 수정이 미치는 범위를 알린다 */}
      <section aria-labelledby="pattern-heading" className="mt-7 flex flex-wrap items-start gap-4 p-4 bg-gray-50 border border-gray-200 rounded-xl">
        {pattern.imageType
          ? <img src={`/api/patterns/${pattern.id}/image?v=${pattern.updatedAt.getTime()}`} alt={`${pattern.name} 패턴`} className="w-16 h-16 object-cover rounded-md border border-gray-200 bg-white" />
          : <span className="grid place-items-center w-16 h-16 rounded-md bg-white border border-gray-200 text-gray-300"><Scissors className="w-6 h-6" /></span>}
        <div className="flex-1 min-w-60">
          <h2 id="pattern-heading" className="text-12 font-semibold text-gray-500">패턴 · 같은 패턴의 품목 공통 설정</h2>
          <p className="mt-0.5 text-15 font-semibold text-gray-900">{patternLabel(pattern)}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-13">
            <dt className="text-gray-500">수선</dt>
            <dd className="flex flex-wrap gap-1">{pattern.alterations.length === 0 ? <span className="text-gray-400">불가</span> :
              pattern.alterations.map((a) => <Badge key={a.alterationTypeId} size="small" variant={a.required ? "info" : "default"}>{a.alterationType.name} {a.required ? "필수" : "선택"}</Badge>)}</dd>
            <dt className="text-gray-500">추천 사이즈표</dt>
            <dd className={recommendation ? "text-gray-700" : "text-gray-400"}>{recommendation ?? (recommendationSizes.size > 0 ? "판매 사이즈와 일치하는 줄 없음" : "미등록")}</dd>
          </dl>
        </div>
        <div className="flex flex-col items-end gap-1 text-13">
          <Link href={`/admin/catalog/patterns?edit=${pattern.id}`} className="font-semibold text-primary-600 hover:underline">패턴 수정</Link>
          {pattern._count.products > 1 && <Link href={`/admin/catalog/products?pattern=${pattern.id}`} className="text-gray-500 hover:underline">같은 패턴 품목 {pattern._count.products}개</Link>}
        </div>
      </section>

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
