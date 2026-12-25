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
    const row = draft?.rows[product.id];
    const target = row && product.supported > 0 && product.exchangeTo.includes(row.receive)
      ? byId.get(row.receive) : undefined;
    const receiving = target ?? product;
    if (!row || row.receive !== receiving.id) {
      rows[product.id] = {
        receive: product.id, skuId: "",
        extra: product.supported > 0 ? 0 : 1, more: [], alts: {},
      };
      continue;
    }
    const skus = new Set(receiving.skus.map(({ id }) => id));
    const alterations = new Set(receiving.alterations.map(({ id }) => id));
    rows[product.id] = {
      ...row,
      // 이전 초안은 자동 선택과 직접 선택을 구분할 수 없으므로 사이즈를 다시 고른다.
      skuId: draft?.manualSizeSelection && skus.has(row.skuId) ? row.skuId : "",
      more: row.more.filter(({ skuId }) => !skuId || skus.has(skuId)),
      alts: Object.fromEntries(Object.entries(row.alts).filter(([id]) => alterations.has(id))),
    };
  }
  return { ...draft, manualSizeSelection: true, rows: pickOnlySizes(products, rows) };
}

// 받을 품목의 사이즈가 하나뿐이면 골라 둔다. 지원 없이 사는 품목은 수량을 0으로 두어, 직접 수량을 올려야 주문에 들어간다.
export function pickOnlySizes(products: Pick<DraftProduct, "id" | "supported" | "skus">[], rows: Draft["rows"]): Draft["rows"] {
  const byId = new Map(products.map((product) => [product.id, product]));
  return Object.fromEntries(Object.entries(rows).map(([id, row]) => {
    const skus = byId.get(row.receive)?.skus ?? [];
    if (row.skuId || skus.length !== 1) return [id, row];
    return [id, { ...row, skuId: skus[0].id, extra: byId.get(id)?.supported ? row.extra : 0 }];
  }));
}

// 교체로 이어진 카드(지원 품목 + 바꿔 받을 품목 + 추가 구입 카드)를 한 묶음으로 모은다.
// 묶음은 첫 카드가 있던 자리에 오고, 묶음의 첫 카드는 지원 품목이다(교체해도 추가 구입 카드가 맨 아래로 떨어지지 않게).
export function groupExchangeCards<T extends { id: string; supported: number; exchangeTo: string[] }>(all: T[], cards: T[]): T[][] {
  const groupOf = new Map<string, string>();
  for (const p of all) if (p.supported > 0 && p.exchangeTo.length > 0) {
    for (const id of [p.id, ...p.exchangeTo, `purchase:${p.id}`]) if (!groupOf.has(id)) groupOf.set(id, p.id);
  }
  const groups = new Map<string, T[]>();
  for (const card of cards) {
    const key = groupOf.get(card.id) ?? card.id;
    groups.set(key, [...(groups.get(key) ?? []), card]);
  }
  return [...groups.values()].map((group) => group.toSorted((a, b) => Number(b.id === groupOf.get(b.id)) - Number(a.id === groupOf.get(a.id))));
}

// 돈 내고 사는 줄: 첫 사이즈의 추가분(extra) + 사이즈를 고른 다른 사이즈 줄
const paidLines = (row: DraftRow): DraftLine[] =>
  row.skuId ? [{ skuId: row.skuId, qty: row.extra }, ...row.more].filter((line) => line.skuId && line.qty > 0) : [];

// 다른 카드의 줄을 이 카드에 합친다. 사이즈가 비어 있으면 첫 줄이 이 카드의 사이즈가 된다.
function addLines(row: DraftRow, lines: DraftLine[], alts: DraftRow["alts"]): DraftRow {
  let next: DraftRow = { ...row, more: [...row.more], alts: Object.keys(row.alts).length ? row.alts : alts };
  for (const { skuId, qty } of lines) {
    if (!next.skuId) next = { ...next, skuId, extra: qty };
    else if (skuId === next.skuId) next = { ...next, extra: Math.min(MAX_EXTRA, next.extra + qty) };
    else {
      const i = next.more.findIndex((line) => line.skuId === skuId);
      if (i < 0) next.more.push({ skuId, qty });
      else next.more[i] = { skuId, qty: Math.min(MAX_EXTRA, next.more[i].qty + qty) };
    }
  }
  return next;
}

// 지원 카드(leadId)의 받을 품목을 바꾼다. 품목마다 카드는 하나만 보이게:
// - 새로 받을 품목의 추가 구입 카드에 적어 둔 사이즈·수량·수선은 지원 카드로 합치고 그 카드는 비운다.
// - 떠나는 품목에서 돈 내고 더 산 수량은 그 품목의 추가 구입 카드로 옮긴다.
// - 무료분의 사이즈·수선(예: 바지 기장)은 memory에 두었다가 다시 그 품목으로 돌아오면 되살린다.
// cardFor: 품목 id → 그 품목을 추가 구입하는 화면 카드 id(없으면 undefined)
export function switchReceive(rows: Draft["rows"], memory: Map<string, DraftRow>, leadId: string, to: string,
  cardFor: (productId: string) => string | undefined): Draft["rows"] {
  const current = rows[leadId];
  const key = (productId: string) => `${leadId}:${productId}`;
  const patch: Draft["rows"] = {};
  const outCard = cardFor(current.receive);
  const paid = paidLines(current);
  if (outCard && paid.length) {
    patch[outCard] = addLines(rows[outCard], paid, current.alts);
    memory.set(key(current.receive), { ...current, extra: 0, more: [] });
  } else memory.set(key(current.receive), current);

  let next = memory.get(key(to)) ?? { ...current, receive: to, skuId: "", extra: 0, more: [], alts: {} };
  const inCard = cardFor(to);
  if (inCard && rows[inCard]?.skuId) {
    next = addLines(next, paidLines(rows[inCard]), rows[inCard].alts);
    patch[inCard] = { ...rows[inCard], skuId: "", extra: 1, more: [], alts: {} };
  }
  patch[leadId] = next;
  return patch;
}
