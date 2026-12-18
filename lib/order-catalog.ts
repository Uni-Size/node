import { prisma } from "@/lib/prisma";
import { remainingSupport, visibleTo } from "@/lib/orders";
import { sharedPurchaseTargets, supportPolicy } from "@/lib/support-policy";
import { recommendedSku } from "@/lib/size-chart";
import { byProduct, bySize } from "@/lib/presentation";

// 사이즈 선택(OrderCreateForm)에 넘길 학생·품목. 손님 화면(/order/new)과 어드민 구입 입력이 같이 쓴다.
export const loadOrderStudent = (studentId: string) => prisma.student.findUnique({ where: { id: studentId }, include: { school: { include: { products: { include: { product: { include: { skus: true, pattern: { select: { part: true, season: true, sizes: { orderBy: { sortOrder: "asc" } }, alterations: { select: { alterationTypeId: true, required: true, alterationType: { select: { name: true } } }, orderBy: { alterationType: { name: "asc" } } } } } } }, exchangesTo: { select: { toProductId: true } } } } } } } });
type OrderStudent = NonNullable<Awaited<ReturnType<typeof loadOrderStudent>>>;

// 패턴 사이즈표 중 이 품목에 실제로 있는 사이즈만 놓고 추천한다
const recommended = (product: { skus: { id: string; size: string }[]; pattern: { sizes: Parameters<typeof recommendedSku>[1] } }, student: { heightCm: number | null; weightKg: number | null }) => recommendedSku(product.skus, product.pattern.sizes, student.heightCm, student.weightKg) ?? undefined;

export async function orderProducts(student: OrderStudent) {
  // 성별에 맞는 카드만 보여 준다. 교체 대상 품목은 카드로 안 보여도 사이즈 목록이 필요해서 같이 넘긴다.
  const visible = student.school.products.filter(sp => visibleTo(sp.gender, student.gender));
  const needed = new Set([...visible.map(sp => sp.productId), ...visible.flatMap(sp => sp.exchangesTo.map(e => e.toProductId))]);
  // 이전 주문(수령 완료 등)에서 이미 받은 지원 수량을 빼고 보여 준다
  const policy = supportPolicy(student.school.products);
  const purchaseTargets = sharedPurchaseTargets(student.school.products, new Set(visible.map((sp) => sp.productId)));
  const left = await remainingSupport(prisma, student.id, policy);
  const supportCard = new Map<string, string>();
  for (const item of visible.toSorted((a, b) => b.supportedQty - a.supportedQty || a.productId.localeCompare(b.productId))) {
    const key = policy.keyFor(item.productId);
    if (!supportCard.has(key) && item.product.skus.length > 0) supportCard.set(key, item.productId);
  }
  const supported = (productId: string) => {
    const key = policy.keyFor(productId);
    if (policy.sharedKeys.has(key) && supportCard.get(key) !== productId) return 0;
    return left.get(key) ?? 0;
  };
  return student.school.products.filter(sp => needed.has(sp.productId)).toSorted((a, b) => byProduct(a.product, b.product)).map(sp => ({ id: sp.product.id, name: sp.product.name, season: sp.product.pattern.season, price: sp.price, nameTagRequired: sp.nameTagRequired, supported: supported(sp.productId), sharedSupport: policy.sharedKeys.has(policy.keyFor(sp.productId)), hidden: !visible.includes(sp) && !purchaseTargets.has(sp.productId), exchangeTo: sp.exchangesTo.map(e => e.toProductId), skus: sp.product.skus.map(s => ({ id: s.id, size: s.size })).sort((a, b) => bySize(a.size, b.size)), recommended: recommended(sp.product, student), alterations: sp.product.pattern.alterations.map(a => ({ id: a.alterationTypeId, name: a.alterationType.name, required: a.required })) }));
}
