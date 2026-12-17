type SupportProduct = {
  productId: string;
  supportedQty: number;
  product: { itemType: string };
  exchangesTo: { toProductId: string }[];
};

export const supportProductSelect = {
  productId: true,
  supportedQty: true,
  product: { select: { itemType: true } },
  exchangesTo: { select: { toProductId: true } },
} as const;

// 맞교환: 어드민이 양쪽 방향 교체를 모두 걸어 둔 두 품목(품목 종류와 무관). 지원을 한 묶음으로 센다.
const mutual = (byId: Map<string, SupportProduct>, a: string, b: string) =>
  Boolean(byId.get(a)?.exchangesTo.some((edge) => edge.toProductId === b) && byId.get(b)?.exchangesTo.some((edge) => edge.toProductId === a));

export function supportPolicy(products: SupportProduct[]) {
  const byId = new Map(products.map((product) => [product.productId, product]));
  const parents = new Map<string, string>();
  const keyFor = (productId: string): string => {
    let key = productId;
    while (parents.has(key)) key = parents.get(key)!;
    return key;
  };
  for (const source of products) {
    for (const { toProductId } of source.exchangesTo) {
      if (!mutual(byId, source.productId, toProductId)) continue;
      const from = keyFor(source.productId);
      const to = keyFor(toProductId);
      if (from !== to) parents.set(to, from);
    }
  }

  const sharedKeys = new Set([...parents.keys()].map(keyFor));
  // 맞교환 묶음은 지원을 설정한 품목 중 가장 작은 지원 수량까지(예: 바지 2·치마 1 → 1벌), 나머지는 각자 지원 수량
  const limits = new Map<string, number>();
  for (const { productId, supportedQty } of products) {
    const key = keyFor(productId);
    const previous = limits.get(key) ?? 0;
    const shared = sharedKeys.has(key) && previous > 0 && supportedQty > 0;
    limits.set(key, shared ? Math.min(previous, supportedQty) : Math.max(previous, supportedQty));
  }
  return { keyFor, limits, sharedKeys };
}

export type SupportPolicy = ReturnType<typeof supportPolicy>;

export function sharedPurchaseTargets(products: SupportProduct[], visibleIds: Set<string>) {
  const byId = new Map(products.map((product) => [product.productId, product]));
  const targets = new Set<string>();
  for (const source of products) {
    if (!visibleIds.has(source.productId)) continue;
    for (const { toProductId } of source.exchangesTo) if (mutual(byId, source.productId, toProductId)) targets.add(toProductId);
  }
  return targets;
}
