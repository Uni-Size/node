import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { Season } from "@prisma/client";
import { byProduct, genderLabel, partLabel, seasonLabel, selectClass } from "@/lib/presentation";
import { buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Table, type Column } from "@/components/ui/Table";
import { ApiForm, DeleteButton } from "@/components/api-form";
import { ProductFields } from "@/components/product-fields";
import { supportPolicy } from "@/lib/support-policy";
import { staffPage } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SchoolDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; add?: string }> }) {
  await staffPage();
  const [{ id }, { edit, add }] = await Promise.all([params, searchParams]);
  const [school, allProducts, patterns] = await Promise.all([
    prisma.school.findUnique({
      where: { id },
      include: { products: { include: { product: { include: { _count: { select: { skus: true } }, pattern: { select: { part: true, season: true } } } }, exchangesTo: { select: { toProductId: true } } }, orderBy: { product: { name: "asc" } } } },
    }),
    prisma.product.findMany({ select: { id: true, name: true, category: true, itemType: true, pattern: { select: { season: true } } } }).then((ps) => ps.sort(byProduct)),
    add === "new" ? prisma.pattern.findMany({
      select: { id: true, name: true, part: true, gender: true, season: true },
      orderBy: [{ season: "asc" }, { name: "asc" }],
    }) : [],
  ]);
  if (!school) notFound();
  school.products.sort((a, b) => byProduct(a.product, b.product));

  const here = `/admin/catalog/schools/${id}`;
  const editing = school.products.find((sp) => sp.productId === edit);
  const creating = add === "new" && !editing;
  const linked = new Set(school.products.map((sp) => sp.productId));
  const addable = allProducts.filter((p) => !linked.has(p.id));
  const nameOf = new Map(school.products.map((sp) => [sp.productId, sp.product.name]));
  // 교체 후보: 이 학교에서 파는 같은 착용 부위(상의/하의)의 다른 품목
  const exchangeCandidates = editing ? school.products.filter((sp) => sp.productId !== editing.productId && sp.product.pattern.part === editing.product.pattern.part) : [];
  const exchangeChecked = new Set(editing?.exchangesTo.map((e) => e.toProductId));
  const policy = supportPolicy(school.products);

  const columns: Column<(typeof school.products)[number]>[] = [
    { key: "name", header: "품목", render: (sp) => <Link href={`/admin/catalog/products/${sp.productId}?school=${id}`} className="font-semibold text-primary-600 hover:underline">{sp.product.name}</Link> },
    { key: "category", header: "분류", render: (sp) => `${sp.product.category} · ${sp.product.itemType}` },
    { key: "skus", header: "사이즈", align: "right", render: (sp) => `${sp.product._count.skus}개` },
    { key: "price", header: "가격", align: "right", render: (sp) => `${sp.price.toLocaleString("ko-KR")}원` },
    { key: "gender", header: "대상", render: (sp) => genderLabel[sp.gender] },
    { key: "supported", header: "지원", align: "right", render: (sp) => {
      const key = policy.keyFor(sp.productId);
      if (policy.sharedKeys.has(key) && policy.limits.get(key)) return "공통 1개";
      return sp.supportedQty > 0 ? `${sp.supportedQty}개` : <span className="text-gray-400">-</span>;
    } },
    { key: "exchange", header: "교체 수령", render: (sp) => (sp.exchangesTo.length > 0 ? sp.exchangesTo.map((e) => nameOf.get(e.toProductId)).join(", ") : <span className="text-gray-400">-</span>) },
    {
      key: "action", header: "관리", render: (sp) => (
        <div className="flex items-start gap-3">
          <Link href={`${here}?edit=${sp.productId}`} className="text-12 text-primary-600 hover:underline">수정</Link>
          <DeleteButton url={`/api/schools/${id}/products/${sp.productId}`} confirmText={`'${sp.product.name}'을(를) 이 학교 판매 목록에서 뺄까요? 품목은 그대로 남습니다.`} label="빼기" />
        </div>
      ),
    },
  ];

  return (
    <>
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-x-2 text-20 sm:text-24 font-bold text-gray-900"><BackLink href="/admin/catalog/schools" label="학교 목록" />{school.name} <small className="text-14 font-medium text-gray-500">{school.year}</small></h1>
          <p className="mt-1 text-13 text-gray-500">이 학교 학생이 주문 화면에서 보는 품목과 가격입니다. 가격 변경은 이후 주문부터 적용됩니다.</p>
        </div>
      </header>
      <section className="grid gap-4 mt-7 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="flex flex-col gap-6 self-start min-w-0">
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
                <Table columns={columns} data={rows} getRowKey={(sp) => sp.productId} emptyMessage={`${seasonLabel[season]} 품목이 없습니다. 오른쪽에서 추가해주세요.`} />
              </div>
            );
          })}
        </div>
        <div className="flex flex-col gap-3 self-start">
          {!editing && (
            <div className="flex flex-wrap gap-2">
              <Link href={`${here}?add=new`} className={buttonClass(creating ? "primary" : "outline", "small")}>새 품목 등록</Link>
              {addable.length > 0 && <Link href={here} className={buttonClass(creating ? "outline" : "primary", "small")}>기존 품목 연결</Link>}
            </div>
          )}
          {editing || creating || addable.length > 0 ? (
            <ApiForm
              key={editing?.productId ?? (creating ? "create" : "link")}
              url={`/api/schools/${id}/products`}
              title={editing ? `${editing.product.name} 수정` : creating ? "새 판매 품목 등록" : "기존 판매 품목 연결"}
              submitLabel={editing ? "저장" : "추가"}
              cancelHref={editing ? here : undefined}
              redirectTo={editing || creating ? here : undefined}
            >
              {editing ? (
                <input type="hidden" name="productId" value={editing.productId} />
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
                  <p className="text-12 text-gray-500">바지와 치마는 어느 쪽에서 체크해도 양방향으로 적용됩니다. 지원이 있는 경우 두 품목을 합쳐 학생당 1벌까지 지원합니다.</p>
                </fieldset>
              )}
            </ApiForm>
          ) : (
            <p className="p-5 bg-white border border-gray-200 rounded-xl text-13 text-gray-500">
              연결할 기존 품목이 없습니다. 새 품목을 등록할 수 있습니다.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
