import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Season } from "@prisma/client";
import { byProduct, partLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton, ModalForm } from "@/components/api-form";
import { RouteDialog } from "@/components/route-dialog";
import { ProductFields } from "@/components/product-fields";
import { GenderCell, PatternCell, ProductCell } from "@/components/catalog-cells";
import { ProductList } from "@/components/link-list";
import { supportPolicy } from "@/lib/support-policy";
import { staffPage } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SchoolDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; add?: string }> }) {
  await staffPage();
  const [{ id }, { edit, add }] = await Promise.all([params, searchParams]);
  const addingRequested = add === "product" || add === "new" || add === "link";
  const [school, allProducts, patterns] = await Promise.all([
    prisma.school.findUnique({
      where: { id },
      include: { products: { include: { product: { include: { _count: { select: { schools: true } }, pattern: { select: { id: true, name: true, part: true, season: true, gender: true } } } }, exchangesTo: { select: { toProductId: true } } }, orderBy: { product: { name: "asc" } } } },
    }),
    prisma.product.findMany({ select: { id: true, name: true, category: true, itemType: true, pattern: { select: { part: true, season: true } } } }).then((ps) => ps.sort(byProduct)),
    addingRequested ? prisma.pattern.findMany({
      select: { id: true, name: true, part: true, gender: true, season: true },
      orderBy: [{ season: "asc" }, { name: "asc" }],
    }) : [],
  ]);
  if (!school) notFound();
  school.products.sort((a, b) => byProduct(a.product, b.product));

  const here = `/admin/catalog/schools/${id}`;
  const editing = school.products.find((sp) => sp.productId === edit);
  const linked = new Set(school.products.map((sp) => sp.productId));
  const addable = allProducts.filter((p) => !linked.has(p.id));
  const adding = addingRequested && !editing;
  const creating = adding && (add === "new" || addable.length === 0);
  const nameOf = new Map(school.products.map((sp) => [sp.productId, sp.product.name]));
  const policy = supportPolicy(school.products);

  const columns: Column<(typeof school.products)[number]>[] = [
    { key: "name", header: "품목", render: (sp) => <ProductCell product={sp.product} school={id} /> },
    // 이 학교 주문 화면에 보이는 학생 성별. 패턴 성별과 다를 때만(예: 공용 패턴 바지를 남학생에게만) 패턴 값을 덧붙인다
    { key: "gender", header: "성별", render: (sp) => <GenderCell gender={sp.gender} pattern={sp.product.pattern.gender} /> },
    { key: "pattern", header: "패턴", render: (sp) => <PatternCell pattern={sp.product.pattern} /> },
    { key: "price", header: "가격(원)", render: (sp) => sp.price.toLocaleString("ko-KR") },
    { key: "supported", header: "지원", render: (sp) => {
      const key = policy.keyFor(sp.productId);
      if (policy.sharedKeys.has(key) && policy.limits.get(key)) return "공통 1";
      return sp.supportedQty > 0 ? sp.supportedQty : <span className="text-gray-400">-</span>;
    } },
    { key: "nameTag", header: "명찰 부착", render: (sp) => {
      if (!sp.nameTagRequired) return <span className="text-gray-400">-</span>;
      if (school.nameTagsEnabled) return "필수";
      return <span className="whitespace-nowrap" title="품목은 부착 필수로 설정되어 있고 학교는 명찰을 사용하지 않습니다.">필수 · 미사용</span>;
    } },
    { key: "exchange", header: "교체 수령", render: (sp) => <ProductList school={id} group={`school-product-${sp.productId}`} products={sp.exchangesTo.map((e) => ({ id: e.toProductId, name: nameOf.get(e.toProductId) ?? "" }))} /> },
    {
      key: "action", header: "관리", render: (sp) => (
        <div className="flex items-start gap-3">
          <Link href={`${here}?edit=${sp.productId}`} scroll={false} aria-haspopup="dialog" className="text-12 text-primary-600 hover:underline">수정</Link>
          <DeleteButton url={`/api/schools/${id}/products/${sp.productId}`} confirmText={`'${sp.product.name}'을(를) 이 학교 판매 목록에서 뺄까요? 품목은 그대로 남습니다.`} label="빼기" />
        </div>
      ),
    },
  ];

  const schoolProducts = school.products;
  const nameTagsEnabled = school.nameTagsEnabled;
  function productForm(editing?: (typeof schoolProducts)[number]) {
    // 교체 후보: 이 학교에서 파는 같은 착용 부위(상의/하의)의 다른 품목
    const exchangeCandidates = editing ? schoolProducts.filter((sp) => sp.productId !== editing.productId && sp.product.pattern.part === editing.product.pattern.part) : [];
    const exchangeChecked = new Set(editing?.exchangesTo.map((e) => e.toProductId));
    return (
      <ApiForm
        key={editing?.productId ?? (creating ? "create" : "link")}
        url={`/api/schools/${id}/products`}
        title={editing ? `${editing.product.name} 수정` : "품목 추가"}
        submitLabel={editing ? "저장" : "추가"}
        cancelHref={here}
        redirectTo={here}
      >
        {!editing && addable.length > 0 && (
          <nav className="flex flex-wrap gap-2" aria-label="품목 추가 방식">
            <Link href={`${here}?add=link`} replace scroll={false} aria-current={creating ? undefined : "page"}
              className={buttonClass(creating ? "outline" : "primary", "small")}>기존 품목 연결</Link>
            <Link href={`${here}?add=new`} replace scroll={false} aria-current={creating ? "page" : undefined}
              className={buttonClass(creating ? "primary" : "outline", "small")}>새 품목 등록</Link>
          </nav>
        )}
        {editing ? (
          <>
            <input type="hidden" name="productId" value={editing.productId} />
            <Input name="name" label="품목 이름" size="sm" defaultValue={editing.product.name} required fullWidth />
            {editing.product._count.schools > 1 && <p className="-mt-2 text-12 text-gray-500">이 품목은 {editing.product._count.schools}개 학교에서 함께 쓰는 품목이라, 이름을 바꾸면 다른 학교에도 똑같이 바뀝니다.</p>}
          </>
        ) : creating ? (
          <>
            <input type="hidden" name="action" value="create" />
            <ProductFields patterns={patterns} />
          </>
        ) : (
          <label className="flex flex-col gap-2 text-15 text-gray-700">
            품목
            <select name="productId" required className={selectClass}>
              <option value="">선택</option>
              {addable.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.category})</option>)}
            </select>
          </label>
        )}
        <Input name="price" label="가격(원)" type="number" min={0} step={1} size="sm" defaultValue={editing?.price} required fullWidth />
        <label className="flex flex-col gap-2 text-15 text-gray-700">
          대상 학생
          <select name="gender" required defaultValue={editing?.gender ?? "UNISEX"} className={selectClass}>
            <option value="UNISEX">공용 (모두)</option>
            <option value="FEMALE">여학생</option>
            <option value="MALE">남학생</option>
          </select>
        </label>
        <p className="-mt-2 text-12 text-gray-500">주문 화면에서 이 품목이 보이는 학생입니다. 교체 대상으로는 성별과 관계없이 받을 수 있습니다(예: 치마는 여학생, 바지는 남학생 + 치마→바지 교체).</p>
        <Input name="supportedQty" label="나라 지원 수량" type="number" min={0} max={10} size="sm" defaultValue={editing?.supportedQty ?? 0} required fullWidth />
        <p className="-mt-2 text-12 text-gray-500">학생 1명당 무료로 지원되는 수량입니다. 지원 수량이 있으면 학생은 반드시 사이즈를 골라 받고, 넘는 수량은 위 가격으로 추가 구입합니다.</p>
        <label className="flex flex-col gap-2 text-15 text-gray-700">
          이 품목의 명찰 부착 규정
          <select name="nameTagRequired" defaultValue={editing?.nameTagRequired ? "yes" : "no"} className={selectClass}>
            <option value="no">부착 의무 없음</option>
            <option value="yes">부착 필수</option>
          </select>
        </label>
        <p className="text-12 text-gray-500">
          {nameTagsEnabled
            ? "매장 부착 신청은 부착 필수 품목에만 표시됩니다. 비용은 벌당 2,000원입니다."
            : "품목별 규정은 저장됩니다. 학교 명찰 사용을 켜면 부착 필수 품목의 매장 신청이 열립니다."}
        </p>
        {editing && (
          <fieldset className="flex flex-col gap-2 text-13 text-gray-700">
            <legend className="mb-1 text-15">교체 수령 ({partLabel[editing.product.pattern.part]})</legend>
            {exchangeCandidates.length === 0 ? (
              <p className="text-12 text-gray-500">이 학교에 같은 착용 부위의 다른 품목이 없습니다. 먼저 판매 품목으로 추가해주세요.</p>
            ) : (
              exchangeCandidates.map((sp) => (
                <label key={sp.productId} className="flex items-center gap-2">
                  <input type="checkbox" name={`exchange-${sp.productId}`} defaultChecked={exchangeChecked.has(sp.productId)} className="w-4 h-4" /> {sp.product.name}(으)로 바꿔 받기 가능
                </label>
              ))
            )}
            <p className="text-12 text-gray-500">어느 쪽에서 체크해도 양방향(맞교환)으로 적용됩니다. 맞교환한 두 품목은 지원을 합쳐서 세므로 지원 수량을 같게 맞춰주세요.</p>
          </fieldset>
        )}
      </ApiForm>
    );
  }

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-x-2 text-20 sm:text-24 font-bold text-gray-900"><BackLink href="/admin/catalog/schools" label="학교 목록" />{school.name} <small className="text-14 font-medium text-gray-500">{school.year}</small></h1>
          <p className="mt-1 text-13 text-gray-700">
            <b>명찰</b> {school.nameTagsEnabled
              ? [school.nameTagBundleSize > 0 ? `공동구매 ${school.nameTagBundleSize}개 묶음 ${school.nameTagBundlePrice.toLocaleString("ko-KR")}원` : "공동구매 없음", `부착 필수 ${school.products.filter((sp) => sp.nameTagRequired).length}개 품목`].join(" · ")
              : "사용 안 함"}
          </p>
          <p className="mt-1 text-13 text-gray-500">이 학교 학생이 주문 화면에서 보는 품목과 가격입니다. 가격 변경은 이후 주문부터 적용됩니다.</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link href={`${here}?add=product`} scroll={false} aria-haspopup="dialog" className={buttonClass("outline", "small")}>품목 추가</Link>
          <ModalForm
            key={`${school.nameTagsEnabled}:${school.nameTagBundleSize}:${school.nameTagBundlePrice}`}
            trigger="명찰 설정" url={`/api/schools/${id}/name-tags`} method="PATCH" title="명찰 설정" submitLabel="명찰 설정 저장"
          >
            <label className="flex flex-col gap-2 text-15 text-gray-700">
              학교 명찰 사용
              <select name="enabled" defaultValue={school.nameTagsEnabled ? "yes" : "no"} className={selectClass}>
                <option value="no">명찰 사용 안 함</option>
                <option value="yes">명찰 사용</option>
              </select>
            </label>
            <Input name="bundleSize" label="한 묶음당 명찰 개수" type="number" min={0} max={100} step={1} defaultValue={school.nameTagBundleSize} required fullWidth />
            <Input name="bundlePrice" label="한 묶음 가격(원)" type="number" min={0} max={1000000} step={1} defaultValue={school.nameTagBundlePrice} required fullWidth />
            <p className="text-12 text-gray-500">명찰을 쓰는 학교는 품목별 부착 규정을 설정하세요. 공동구매를 운영하지 않으면 묶음 개수와 가격을 모두 0으로 저장하세요.</p>
          </ModalForm>
        </div>
      </header>
      {(editing || adding) && (
        <RouteDialog title={editing ? `${editing.product.name} 수정` : "품목 추가"} closeHref={here}>
          {productForm(editing)}
        </RouteDialog>
      )}
      <section className="mt-7">
        <div className="flex flex-col gap-6 min-w-0">
          {(["WINTER", "SUMMER"] as Season[]).map((season) => {
            const rows = school.products.filter((sp) => sp.product.pattern.season === season);
            const amounts = new Map<string, number>();
            for (const sp of rows) {
              const key = policy.keyFor(sp.productId);
              const amount = sp.price * (policy.limits.get(key) ?? 0);
              amounts.set(key, Math.max(amounts.get(key) ?? 0, amount));
            }
            const support = [...amounts.values()].reduce((sum, amount) => sum + amount, 0);
            const hasSharedSupport = rows.some((sp) => policy.sharedKeys.has(policy.keyFor(sp.productId)));
            return (
              <div key={season}>
                <h2 className="flex items-baseline gap-2 mb-3 text-16 font-semibold text-gray-900">
                  {seasonLabel[season]}
                  <small className="text-12 font-normal text-gray-500">{rows.length}개 품목{support > 0 && ` · ${hasSharedSupport ? "최대 지원금" : "지원금"} ${support.toLocaleString("ko-KR")}원`}</small>
                </h2>
                <Table columns={columns} data={rows} getRowKey={(sp) => sp.productId} emptyMessage={`${seasonLabel[season]} 품목이 없습니다. 위의 버튼으로 추가해주세요.`} />
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
