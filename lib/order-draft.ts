import { z } from "zod";

import { MAX_NAME_TAG_BUNDLES } from "./name-tags";

export const MAX_EXTRA = 10;

const lineSchema = z.object({ skuId: z.string(), qty: z.number().int().min(1).max(MAX_EXTRA) });
const rowSchema = z.object({
  receive: z.string(),
  skuId: z.string(),
  extra: z.number().int().min(0).max(MAX_EXTRA),
  more: z.array(lineSchema),
  alts: z.record(z.string(), z.string().max(100)),
});
const draftSchema = z.object({
  rows: z.record(z.string(), rowSchema),
  manualSizeSelection: z.literal(true).optional(),
  nameTagBundleQty: z.number().int().min(0).max(MAX_NAME_TAG_BUNDLES).optional(),
  nameTagAttachments: z.record(z.string(), z.number().int().min(0).max(20)).optional(),
});

export type Draft = z.infer<typeof draftSchema>;
export type DraftRow = z.infer<typeof rowSchema>;
export type DraftLine = z.infer<typeof lineSchema>;

type DraftProduct = {
  id: string;
  supported: number;
  hidden: boolean;
  exchangeTo: string[];
  skus: { id: string }[];
  alterations: { id: string }[];
};

export function restoreOrderDraft(products: DraftProduct[], saved: string | null = null): Draft {
  let draft: Draft | undefined;
  if (saved !== null) {
    try {
      const result = draftSchema.safeParse(JSON.parse(saved));
      if (result.success) draft = result.data;
    } catch {
      // 이전 버전이나 손상된 저장 내용은 기본값으로 시작한다.
    }
  }
  const byId = new Map(products.map((product) => [product.id, product]));
  const rows: Draft["rows"] = {};
  for (const product of products) {
    if (product.hidden) continue;
    const minimum = product.supported > 0 ? 0 : 1;
    const row = draft?.rows[product.id];
    const target = row && product.supported > 0 && product.exchangeTo.includes(row.receive)
      ? byId.get(row.receive) : undefined;
    const receiving = target ?? product;
    if (!row || row.receive !== receiving.id) {
      rows[product.id] = {
        receive: product.id, skuId: "",
        extra: minimum, more: [], alts: {},
      };
      continue;
    }
    const skus = new Set(receiving.skus.map(({ id }) => id));
    const alterations = new Set(receiving.alterations.map(({ id }) => id));
    rows[product.id] = {
      ...row,
      // 이전 초안은 자동 선택과 직접 선택을 구분할 수 없으므로 사이즈를 다시 고른다.
      skuId: draft?.manualSizeSelection && skus.has(row.skuId) ? row.skuId : "",
      extra: Math.max(row.extra, minimum),
      more: row.more.filter(({ skuId }) => !skuId || skus.has(skuId)),
      alts: Object.fromEntries(Object.entries(row.alts).filter(([id]) => alterations.has(id))),
    };
  }
  return { ...draft, manualSizeSelection: true, rows };
}
