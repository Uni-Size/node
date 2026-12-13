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

export function supportPolicy(products: SupportProduct[]) {
  const byId = new Map(products.map((product) => [product.productId, product]));
  const parents = new Map<string, string>();
  const keyFor = (productId: string): string => {
    let key = productId;
    while (parents.has(key)) key = parents.get(key)!;
    return key;
  };
  for (const source of products) {
    if (source.product.itemType !== "바지") continue;
    for (const { toProductId } of source.exchangesTo) {
      const target = byId.get(toProductId);
      if (target?.product.itemType !== "치마" || !target.exchangesTo.some((edge) => edge.toProductId === source.productId)) continue;
      const from = keyFor(source.productId);
      const to = keyFor(toProductId);
      if (from !== to) parents.set(to, from);
    }
  }

  const sharedKeys = new Set([...parents.keys()].map(keyFor));
  const limits = new Map<string, number>();
  for (const { productId, supportedQty } of products) {
    const key = keyFor(productId);
    const quantity = sharedKeys.has(key) ? Math.min(1, supportedQty) : supportedQty;
    limits.set(key, Math.max(limits.get(key) ?? 0, quantity));
  }
  return { keyFor, limits, sharedKeys };
}

export type SupportPolicy = ReturnType<typeof supportPolicy>;

export function sharedPurchaseTargets(products: SupportProduct[], visibleIds: Set<string>) {
  const byId = new Map(products.map((product) => [product.productId, product]));
  const targets = new Set<string>();
  for (const source of products) {
    if (!visibleIds.has(source.productId)) continue;
    const opposite = source.product.itemType === "바지" ? "치마" : source.product.itemType === "치마" ? "바지" : null;
    if (!opposite) continue;
    for (const { toProductId } of source.exchangesTo) {
      const target = byId.get(toProductId);
      if (target?.product.itemType === opposite && target.exchangesTo.some((edge) => edge.toProductId === source.productId)) {
        targets.add(toProductId);
      }
    }
  }
  return targets;
}
