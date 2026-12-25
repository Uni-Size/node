"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, ChevronDown, Minus, Plus, X } from "lucide-react";
import { postJson } from "@/lib/api";
import { badAlterationNote, isLengthAlteration } from "@/lib/alteration";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Button } from "@/components/ui/Button";
import { openModal } from "@/components/ui/ModalDialog";
import { ExchangeNoticeModal } from "@/components/exchange-notice-modal";
import { Badge } from "@/components/ui/Badge";
import { seasonLabel } from "@/lib/presentation";
import { MAX_NAME_TAG_BUNDLES, NAME_TAG_ATTACHMENT_PRICE } from "@/lib/name-tags";
import { MAX_EXTRA, groupExchangeCards, pickOnlySizes, restoreOrderDraft, switchReceive, type Draft, type DraftLine, type DraftRow } from "@/lib/order-draft";

// hidden: 학생 성별에 안 맞아 카드로는 안 보이고 교체 대상으로만 쓰는 품목
type Season = "WINTER" | "SUMMER";
type Product = { id: string; name: string; season: Season; nameTagRequired: boolean; supported: number; sharedSupport: boolean; hidden: boolean; exchangeTo: string[]; skus: { id: string; size: string }[]; recommended?: string; alterations: { id: string; name: string; required: boolean }[]; purchaseOf?: string };

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
// 고르기 전(추천 사이즈만 보이는 상태)은 비활성처럼 흐리게, 고르면 진하게
const sizeSelectClass = (picked: boolean) =>
  `min-h-11 w-full min-w-0 rounded-md border px-3 text-16 ${picked ? "border-gray-200 bg-white text-gray-900" : "border-gray-100 bg-gray-050 text-gray-400"}`;
const missingAlteration = (product: Product, row: DraftRow) =>
  product.alterations.find((a) => (a.required || a.id in row.alts) && badAlterationNote(a.name, row.alts[a.id]?.trim() ?? ""));

// 두 개 중 하나 고르는 버튼 묶음. 고른 쪽이 눈에 띄게 보여서 "다른 선택지가 있다"는 걸 바로 알 수 있다.
function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: React.ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`flex items-center justify-center gap-1 min-h-9 px-2 rounded-md border text-13 break-keep transition-colors ${on ? "border-primary-500 bg-primary-050 text-primary-700 font-semibold" : "border-gray-200 bg-white text-gray-600"}`}
          >
            {on && <Check className="size-3.5 shrink-0" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Stepper({ value, min, max = MAX_EXTRA, onChange, label, disabled = false, compact = true }: {
  value: number; min: number; max?: number; onChange: (v: number) => void; label: string; disabled?: boolean; compact?: boolean;
}) {
  const btn = `grid shrink-0 place-items-center rounded-md border border-gray-200 bg-white text-gray-700 disabled:opacity-40 ${compact ? "size-8" : "size-10"}`;
  return (
    <div role="group" className="flex shrink-0 items-center gap-2" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={disabled || value <= min} aria-label={`${label} 줄이기`}><Minus className="w-4 h-4" /></button>
      <span className={`min-w-5 text-center text-14 font-semibold tabular-nums ${disabled ? "text-gray-400" : ""}`} aria-live="polite">{value}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={disabled || value >= max} aria-label={`${label} 늘리기`}><Plus className="w-4 h-4" /></button>
    </div>
  );
}

// 금액은 어드민에서만 보여 준다(학생 화면은 nameTagBundle.price를 넘기지 않는다).
// staff: 어드민이 학생 대신 입력한다. 주문 API에 스태프로 보내고, 끝나면 어드민 주문 상세로 간다.
export function OrderCreateForm({ studentId, guardianId, products: catalog, nameTagsEnabled, nameTagBundle, staff = false }: { studentId: string; guardianId: string; products: Product[]; nameTagsEnabled: boolean; nameTagBundle: { size: number; price?: number }; staff?: boolean }) {
  const all = useMemo(() => [
    ...catalog,
    ...catalog.filter((p) => p.sharedSupport && p.supported > 0 && !p.hidden).map((p) => ({
      ...p, id: `purchase:${p.id}`, purchaseOf: p.id, supported: 0, exchangeTo: [],
    })),
  ], [catalog]);
  const router = useRouter();
  const [error, setError] = useState("");
  const [extraLimitProduct, setExtraLimitProduct] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const storageKey = `unisize:order-draft:v1:${guardianId}:${studentId}`;
  const defaults = useMemo(() => restoreOrderDraft(all), [all]);
  const [draft, setDraft] = useState(defaults);
  const latestDraft = useRef(draft);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const rows = { ...defaults.rows, ...draft.rows };
  const supportedReceipts = new Set(all.filter((p) => p.sharedSupport && p.supported > 0)
    .map((p) => rows[p.id].receive));
  const products = all.filter((p) => !p.hidden && (p.supported > 0 ||
    !supportedReceipts.has(p.purchaseOf ?? p.id) || Boolean(rows[p.id].skuId && (rows[p.id].extra > 0 || rows[p.id].more.length > 0))));

  useEffect(() => {
    try {
      const restored = restoreOrderDraft(all, sessionStorage.getItem(storageKey));
      latestDraft.current = restored;
      setDraft(restored);
    } catch {
      setStorageError(true);
    }
    setReady(true);
  }, [all, storageKey]);

  function saveDraft(changed: Draft) {
    const next = { ...changed, rows: pickOnlySizes(all, changed.rows) };
    latestDraft.current = next;
    setDraft(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  // 동복·하복 탭: 품목이 있는 계절만 탭으로 보여 준다
  const seasons = (["WINTER", "SUMMER"] as const).filter((s) => products.some((p) => p.season === s));
  const [tab, setTab] = useState<Season>(seasons[0] ?? "WINTER");
  const [expanded, setExpanded] = useState<string | null>(null);
  const focusExtraSize = useRef<string | null>(null);
  const notice = useRef<HTMLDialogElement>(null); // 학부모: 저장 전 교환·환불 안내
  // ponytail: 탭 안 메모리만 — 새로고침하면 지금 고른 품목만 임시 저장에서 복원된다. 필요하면 Draft에 품목별 입력을 저장
  const receiveMemory = useRef(new Map<string, DraftRow>());
  const byId = new Map(all.map((p) => [p.id, p]));
  const seasonGroups = groupExchangeCards(all, products.filter((p) => p.season === tab));
  const update = (id: string, patch: Partial<DraftRow>) => {
    const current = latestDraft.current;
    saveDraft({ ...current, rows: { ...current.rows, [id]: { ...current.rows[id], ...patch } } });
  };
  // 수선 내용 입력. 동복에 적으면(예: 바지 기장) 같은 수선이 있는 하복 품목에 기본값으로 채운다.
  // 하복 칸이 비었거나 아직 동복 값을 따라가는 중일 때만 채우고, 하복에서 따로 고친 값은 건드리지 않는다.
  function setAlteration(product: Product, altId: string, note: string) {
    const current = latestDraft.current;
    const allRows = { ...defaults.rows, ...current.rows };
    const before = allRows[product.id].alts[altId] ?? "";
    const next = { ...current.rows, [product.id]: { ...allRows[product.id], alts: { ...allRows[product.id].alts, [altId]: note } } };
    if (product.season === "WINTER") for (const summer of all) {
      if (summer.season !== "SUMMER") continue;
      const row = allRows[summer.id];
      if (!row) continue; // 숨김 품목은 줄이 없다
      const alt = (byId.get(row.receive) ?? summer).alterations.find((a) => a.id === altId);
      const value = row.alts[altId] ?? "";
      if (alt && (alt.required || altId in row.alts) && (value === "" || value === before)) next[summer.id] = { ...row, alts: { ...row.alts, [altId]: note } };
    }
    saveDraft({ ...current, rows: next });
  }
  const setMore = (id: string, i: number, patch: Partial<DraftLine> | null) =>
    update(id, { more: patch ? rows[id].more.map((l, j) => (j === i ? { ...l, ...patch } : l)) : rows[id].more.filter((_, j) => j !== i) });
  function selectExtraSize(id: string, index: number, skuId: string) {
    setExtraLimitProduct(null);
    const row = rows[id];
    const line = row.more[index];
    if (!skuId || skuId === line.skuId) {
      setMore(id, index, { skuId });
      return;
    }
    const matchesMain = skuId === row.skuId;
    const duplicate = row.more.findIndex((other, i) => i !== index && other.skuId === skuId);
    if (!matchesMain && duplicate < 0) {
      setMore(id, index, { skuId });
      return;
    }
    const quantity = (matchesMain ? row.extra : row.more[duplicate].qty) + line.qty;
    if (quantity > MAX_EXTRA) {
      setExtraLimitProduct(id);
      return;
    }
    const more = row.more
      .map((other, i) => !matchesMain && i === duplicate ? { ...other, qty: quantity } : other)
      .filter((_, i) => i !== index);
    update(id, { extra: matchesMain ? quantity : row.extra, more });
  }
  function changeExpanded(next: string | null) {
    if (expanded && expanded !== next) {
      const previous = latestDraft.current.rows[expanded];
      if (previous?.more.some((line) => !line.skuId)) {
        update(expanded, { more: previous.more.filter((line) => line.skuId) });
      }
    }
    setExpanded(next);
  }
  // 유료 수량 = 첫 사이즈 추가분 + 사이즈를 고른 다른 사이즈 줄
  const paidQty = (r: DraftRow) => r.extra + r.more.reduce((n, l) => n + (l.skuId ? l.qty : 0), 0);

  // 사이즈를 골랐어도 주문 수량이 0이면 주문에 넣지 않는다.
  const picked = products.filter((p) => rows[p.id].skuId && p.supported + paidQty(rows[p.id]) > 0);

  const items = picked.toSorted((a, b) => b.supported - a.supported).flatMap((product) => {
    const row = rows[product.id];
    const from = row.receive !== product.id ? { exchangedFromProductId: product.id } : {}; // 교체 수령: 원래 지원 품목을 보낸다
    return [{ skuId: row.skuId, qty: product.supported + row.extra }, ...row.more.filter((line) => line.skuId)]
      .filter((line) => line.qty > 0)
      .map((line) => ({ skuId: line.skuId, quantity: line.qty, alterations: Object.entries(row.alts).map(([id, note]) => ({ id, note })), ...from }));
  });
  const nameTagSkus = new Map(all.flatMap((product) =>
    product.skus.map((sku) => [sku.id, {
      label: `${product.name} ${sku.size}`,
      required: product.nameTagRequired,
    }] as const)
  ));
  const selectedNameTagItems = new Map<string, number>();
  if (nameTagsEnabled) {
    for (const { skuId, quantity } of items) {
      selectedNameTagItems.set(skuId, (selectedNameTagItems.get(skuId) ?? 0) + quantity);
    }
  }
  const nameTagRequirements = [...selectedNameTagItems.keys()].filter((skuId) => nameTagSkus.get(skuId)?.required);
  const requestedBundles = nameTagsEnabled && nameTagBundle.size > 0 ? draft.nameTagBundleQty ?? 0 : 0;
  const nameTagAttachments = [...selectedNameTagItems]
    .filter(([skuId]) => nameTagSkus.get(skuId)?.required)
    .map(([skuId, orderedQty]) => {
      const max = Math.min(orderedQty, 20);
      const selectedQty = draft.nameTagAttachments?.[skuId] ?? (requestedBundles > 0 ? max : 0);
      return { skuId, max, label: nameTagSkus.get(skuId)!.label, quantity: Math.min(max, selectedQty) };
    });
  const attachmentQty = nameTagAttachments.reduce((sum, line) => sum + line.quantity, 0);
  const requiredBundles = requestedBundles > 0 ? Math.ceil(attachmentQty / nameTagBundle.size) : 0;
  const bundleQty = Math.min(MAX_NAME_TAG_BUNDLES, Math.max(requestedBundles, requiredBundles));
  const showNameTags = nameTagsEnabled && (nameTagBundle.size > 0 || nameTagRequirements.length > 0 || nameTagAttachments.length > 0);
  const attachmentTotal = attachmentQty * NAME_TAG_ATTACHMENT_PRICE;
  const bundleLimitMessage = requiredBundles > MAX_NAME_TAG_BUNDLES
    ? `공동구매는 최대 ${MAX_NAME_TAG_BUNDLES}묶음까지 가능해요. 명찰 부착 수량을 줄여주세요.`
    : "";
  const setBundleQty = (quantity: number) => saveDraft({ ...latestDraft.current, nameTagBundleQty: quantity });

  function reviewOrder(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ready || loading) return;
    setError("");
    // 다른 탭의 필수 품목은 브라우저 required 검사에 안 걸려서 직접 확인하고 그 탭으로 옮긴다
    const missing = products.find((p) => p.supported > 0 && !rows[p.id].skuId);
    if (missing) {
      changeExpanded(null);
      setTab(missing.season);
      return setError(`${seasonLabel[missing.season]} 탭의 ${missing.name} 사이즈를 선택해주세요.`);
    }
    const blank = picked.find((p) => {
      const row = rows[p.id];
      const receiving = byId.get(row.receive) ?? p;
      return missingAlteration(receiving, row);
    });
    if (blank) {
      setTab(blank.season);
      changeExpanded(null);
      const row = rows[blank.id];
      // 교체 수령이면 받을 품목(예: 치마 대신 바지) 이름으로 안내한다
      const receiving = byId.get(row.receive) ?? blank;
      const alteration = missingAlteration(receiving, row);
      requestAnimationFrame(() => document.getElementById(`alteration-${blank.id}-${alteration?.id}`)?.focus());
      return setError(alteration && isLengthAlteration(alteration.name) ? `${receiving.name}의 ${alteration.name}은 총 길이를 인치(inch) 숫자로 적어주세요.` : `${receiving.name}의 수선 내용을 적어주세요.`);
    }
    if (!items.length) return setError("주문할 품목의 사이즈와 수량을 선택해주세요.");
    if (bundleLimitMessage) return setError(bundleLimitMessage);
    if (staff) submitOrder();
    else openModal(notice.current);
  }

  async function submitOrder() {
    if (loading) return;
    setLoading(true);
    setError("");
    let j: { id: string };
    try {
      j = await postJson("/api/orders", { idempotencyKey, studentId, asStaff: staff, items, nameTagBundleQty: bundleQty,
        nameTagAttachments: nameTagAttachments.filter((line) => line.quantity > 0).map(({ skuId, quantity }) => ({ skuId, quantity })),
      });
    } catch (err) {
      setLoading(false);
      return setError((err as Error).message);
    }
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // 주문 저장은 완료됐으므로 주문 상세로 이동한다.
    }
    router.replace(staff ? `/admin/orders/${j.id}` : `/order/${j.id}`);
  }

  if (!ready) return <p role="status" className="mt-6 text-14 text-gray-500">사이즈 입력 내용을 불러오는 중이에요.</p>;

  return (
    <form onSubmit={reviewOrder} className="mt-6 flex flex-col gap-4">
      {storageError && <ErrorMessage>이 탭에 입력 내용을 임시 저장할 수 없어요.</ErrorMessage>}
      {seasons.length > 1 && (
        <div role="tablist" aria-label="계절" className="flex gap-1 border-b border-gray-200">
          {seasons.map((s) => {
            const on = s === tab;
            const list = products.filter((p) => p.season === s);
            const done = list.filter((p) => rows[p.id].skuId).length;
            return (
              <button key={s} type="button" role="tab" aria-selected={on} onClick={() => {
                if (!on) changeExpanded(null);
                setTab(s);
              }}
                className={`flex-1 px-4 py-2.5 -mb-px border-b-2 text-15 ${on ? "border-primary-900 font-semibold text-gray-900" : "border-transparent text-gray-500"}`}>
                {seasonLabel[s]}
                <span className={`ml-1.5 px-1.5 rounded-full text-11 tabular-nums ${on ? "bg-primary-900 text-white" : "bg-gray-100 text-gray-600"}`}>{done}/{list.length}</span>
              </button>
            );
          })}
        </div>
      )}
      {products.length > 0 && (
        <section aria-label={`${seasonLabel[tab]} 품목과 사이즈`} className="flex flex-col gap-3">
          {seasonGroups.map((cards) => {
            const body = cards.map((p) => {
            const row = rows[p.id];
            // 교체하면 사이즈·추가 구입 가격은 바꾼 품목 기준, 지원 수량은 원래 품목(p) 기준
            const r = byId.get(row.receive) ?? p;
            const supported = p.supported > 0;
            const recommendedSize = r.skus.find((sku) => sku.id === r.recommended)?.size;
            const open = expanded === p.id;
            const detailId = `order-options-${p.id}`;
            const toggleId = `${detailId}-toggle`;
            const hasSize = Boolean(row.skuId);
            const optionsEnabled = hasSize;
            const showAlterations = hasSize && p.supported + paidQty(row) > 0 && r.alterations.length > 0;
            const detailLabel = "다른 사이즈 추가";
            const extraLines = supported && hasSize && row.extra > 0
              ? [{ skuId: row.skuId, qty: row.extra }, ...row.more]
              : row.more;
            const extraSizes = extraLines.filter(({ skuId }) => skuId).map(({ skuId, qty }) => ({
              size: r.skus.find((sku) => sku.id === skuId)?.size, qty,
            }));

            return (
              <article key={p.id} className="rounded-xl border border-gray-200 bg-white">
                <div className="flex flex-col gap-3 p-3 sm:p-4">
                  <h3 className="flex min-w-0 flex-wrap items-center gap-1.5 break-keep text-15 font-semibold text-gray-900">
                    {supported && <Badge variant="info" size="small">지원 {p.supported}벌</Badge>}
                    {r.name}
                    {r !== p && <span className="text-13 font-normal text-gray-500">{p.name} 대신</span>}
                  </h3>
                  <div className="flex items-center justify-between gap-3">
                    <div className="w-52 min-w-0">
                      <select
                        aria-label={`${r.name} ${supported ? "지원" : "구입"} 사이즈`}
                        value={row.skuId}
                        onChange={(e) => {
                          update(p.id, { skuId: e.target.value });
                          if (open) {
                            changeExpanded(null);
                          }
                        }}
                        required={supported}
                        className={sizeSelectClass(hasSize)}
                      >
                        {r.skus.length !== 1 && <option value="">{recommendedSize ? `추천 ${recommendedSize}` : supported ? "선택" : "미선택"}</option>}
                        {r.skus.map((s) => <option key={s.id} value={s.id} className="text-gray-900">{s.size}{s.id === r.recommended ? " (추천)" : ""}</option>)}
                      </select>
                    </div>
                    <Stepper compact={false} label={`${r.name} ${supported ? "지원 포함" : "구입"} 수량`}
                      value={hasSize ? p.supported + row.extra : p.supported} min={p.supported} max={p.supported + MAX_EXTRA}
                      onChange={(quantity) => update(p.id, { extra: quantity - p.supported })} disabled={!hasSize} />
                  </div>
                  {showAlterations && (
                    <div className="grid gap-2">
                      {r.alterations.map((a) => {
                        const on = a.required || a.id in row.alts;
                        const inputId = `alteration-${p.id}-${a.id}`;
                        return (
                          <div key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <label htmlFor={a.required ? inputId : `${inputId}-enabled`} className="flex min-h-8 min-w-20 items-center gap-1.5 text-12 text-gray-700">
                              {a.required ? <span className="text-11 font-semibold text-primary-700">필수</span> : (
                                <input id={`${inputId}-enabled`} type="checkbox" className="size-4 shrink-0" checked={on}
                                  onChange={(e) => update(p.id, { alts: e.target.checked ? { ...row.alts, [a.id]: "" } : Object.fromEntries(Object.entries(row.alts).filter(([id]) => id !== a.id)) })} />
                              )}
                              {a.name}
                            </label>
                            {on && (
                              <div className="flex min-w-32 flex-1 items-center gap-1.5">
                                {isLengthAlteration(a.name) ? (
                                  <>
                                    <input id={inputId} type="number" inputMode="decimal" min={10} max={60} step={0.5} value={row.alts[a.id] ?? ""}
                                      onChange={(e) => setAlteration(p, a.id, e.target.value)}
                                      placeholder="총 길이 예: 38" aria-label={`${r.name} ${a.name} 총 길이(인치)`} aria-required
                                      className="h-8 w-full min-w-0 rounded-md border border-gray-200 bg-white px-2 text-13" />
                                    <span className="shrink-0 text-12 text-gray-600">inch</span>
                                  </>
                                ) : (
                                  <input id={inputId} value={row.alts[a.id] ?? ""} maxLength={100}
                                    onChange={(e) => setAlteration(p, a.id, e.target.value)}
                                    placeholder="예: 1cm 줄임" aria-label={`${r.name} ${a.name} 수선 내용`} aria-required
                                    className="h-8 w-full min-w-0 rounded-md border border-gray-200 bg-white px-2 text-13" />
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                    {!open && extraSizes.length > 0 && (
                      <ul aria-label="추가 구입 사이즈와 수량" className="mr-auto flex flex-wrap gap-1.5 text-14 font-semibold text-gray-900">
                        {extraSizes.map(({ size, qty }, index) => (
                          <li key={index} className="whitespace-nowrap rounded-md bg-primary-050 px-2 py-1 tabular-nums">
                            {size} 사이즈 · {qty}벌
                          </li>
                        ))}
                      </ul>
                    )}
                    <button id={toggleId} type="button" disabled={!optionsEnabled} onClick={() => {
                      if (open) {
                        changeExpanded(null);
                        return;
                      }
                        setExtraLimitProduct(null);
                      if (hasSize) {
                        if (row.more.length === 0) update(p.id, { more: [{ skuId: "", qty: 1 }] });
                        focusExtraSize.current = p.id;
                      }
                      changeExpanded(p.id);
                    }}
                      aria-label={`${r.name} ${detailLabel}`} aria-expanded={open} aria-controls={open ? detailId : undefined}
                      className="inline-flex min-h-8 items-center gap-1 text-13 font-semibold text-primary-900 disabled:opacity-40">
                      {open ? <ChevronDown className="size-3.5 rotate-180" /> : <Plus className="size-3.5" />}
                      {detailLabel}
                    </button>
                  </div>
                </div>
                {open && optionsEnabled && (
                  <div id={detailId} role="region" aria-label={`${r.name} 상세 옵션`} className="flex flex-col gap-3 border-t border-gray-200 bg-gray-050 p-3 sm:p-4">
                    {hasSize && (
                      <>
                        {row.more.map((line, index) => (
                          <div key={index} className="flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-15 font-semibold text-gray-900">추가 사이즈 {index + 1}</span>
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={() => setMore(p.id, index, null)} aria-label={`${r.name} 다른 사이즈 ${index + 1} 삭제`}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-md border border-gray-200 px-2 text-12 text-gray-700">
                                  <X className="size-3.5" /> 삭제
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <div className="w-52 min-w-0">
                                <select aria-label={`${r.name} 다른 사이즈 ${index + 1}`}
                                  value={line.skuId} onChange={(event) => selectExtraSize(p.id, index, event.target.value)}
                                  className={sizeSelectClass(!!line.skuId)}
                                  ref={index === 0 ? (select) => {
                                    if (select && focusExtraSize.current === p.id) {
                                      focusExtraSize.current = null;
                                      select.focus();
                                    }
                                  } : undefined}>
                                  <option value="">{recommendedSize ? `추천 ${recommendedSize}` : "선택"}</option>
                                  {r.skus.map((sku) => (
                                    <option key={sku.id} value={sku.id} className="text-gray-900">
                                      {sku.size}{sku.id === r.recommended ? " (추천)" : ""}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <Stepper compact={false} label={`${r.name} 다른 사이즈 ${index + 1} 수량`} value={line.skuId ? line.qty : 0}
                                min={1} disabled={!line.skuId} onChange={(qty) => setMore(p.id, index, { qty })} />
                            </div>
                          </div>
                        ))}
                        {extraLimitProduct === p.id && <ErrorMessage compact>같은 사이즈는 최대 {MAX_EXTRA}벌까지 추가할 수 있어요.</ErrorMessage>}
                        <button type="button" onClick={() => update(p.id, { more: [...row.more, { skuId: "", qty: 1 }] })}
                          className="inline-flex min-h-8 items-center gap-1 self-end text-13 font-semibold text-primary-900">
                          <Plus className="size-3.5" /> 다른 사이즈 추가
                        </button>
                        <Button type="button" size="small" className="min-h-10 text-14!" onClick={() => {
                          changeExpanded(null);
                          document.getElementById(toggleId)?.focus();
                        }}>선택 완료</Button>
                      </>
                    )}
                  </div>
                )}
              </article>
            );
            });
            // 받을 품목 고르기는 묶음 맨 위 지원 품목 카드 몫이다(교체 상대가 숨겨진 품목이면 카드 하나여도 묶음으로 보여 준다)
            const lead = cards[0];
            const leadRow = rows[lead.id];
            const choices = lead.supported > 0 ? [lead.id, ...lead.exchangeTo.filter((id) => byId.has(id))] : [];
            if (cards.length === 1 && choices.length < 2) return body[0];
            const root = byId.get(lead.purchaseOf ?? lead.id)!;
            const names = [root, ...root.exchangeTo.flatMap((id) => byId.get(id) ?? [])].map((c) => c.name);
            return (
              <div key={`group-${cards[0].id}`} role="group" aria-label={`교체 가능: ${names.join(", ")}`} className="flex flex-col gap-2 rounded-2xl border border-primary-100 bg-primary-050 p-2">
                <p className="flex items-center gap-1 px-1 text-12 font-semibold text-primary-700"><ArrowLeftRight className="size-3.5" />교체 가능 · {names.join("·")}</p>
                {choices.length > 1 && (
                  <Choice
                    label={`${lead.name} 받을 품목`}
                    value={leadRow.receive}
                    onChange={(v) => {
                      const cardFor = (productId: string) => {
                        const card = byId.get(productId === lead.id ? `purchase:${lead.id}` : productId);
                        return card && !card.hidden ? card.id : undefined;
                      };
                      const current = latestDraft.current;
                      saveDraft({ ...current, rows: { ...current.rows, ...switchReceive({ ...rows, ...current.rows }, receiveMemory.current, lead.id, v, cardFor) } });
                    }}
                    options={choices.map((id) => ({ value: id, label: byId.get(id)!.name }))}
                  />
                )}
                {body}
              </div>
            );
          })}
        </section>
      )}
      {products.length === 0 && <p className="text-14 text-gray-500">학교에 등록된 판매 상품이 없습니다. 매장에 문의해주세요.</p>}

      {products.length > 0 && showNameTags && (
        <section className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 text-14 text-gray-700">
          <h2 className="text-16 font-semibold text-gray-900">명찰</h2>
          {nameTagBundle.size > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <b>명찰 공동구매</b>
                  <p className="text-13 text-gray-500">한 묶음 {nameTagBundle.size}개{nameTagBundle.price !== undefined && ` · ${won(nameTagBundle.price)}`}</p>
                </div>
                <Stepper label="명찰 묶음 수량" value={bundleQty} min={requiredBundles > 1 ? Math.min(requiredBundles, MAX_NAME_TAG_BUNDLES) : 0}
                  max={MAX_NAME_TAG_BUNDLES} onChange={setBundleQty} />
              </div>
              {bundleQty > requestedBundles && (
                <p className="text-13 text-gray-600">부착 신청 {attachmentQty}벌에 맞춰 명찰을 {bundleQty}묶음으로 늘렸어요.</p>
              )}
              {requiredBundles > 1 && (
                <button type="button" className="text-12 text-gray-600 underline" onClick={() => setBundleQty(0)}>공동구매 취소</button>
              )}
              {bundleLimitMessage && <ErrorMessage compact>{bundleLimitMessage}</ErrorMessage>}
            </div>
          )}
          {nameTagRequirements.length > 0 && (
            <div>
              <p className="font-semibold">학교 규정상 명찰 부착이 필요한 품목</p>
              <ul className="list-disc pl-5">
                {nameTagRequirements.map((skuId) => <li key={skuId}>{nameTagSkus.get(skuId)!.label}</li>)}
              </ul>
            </div>
          )}
          {bundleQty === 0 && attachmentTotal > 0 && <p className="break-keep">부착에 사용할 명찰을 매장에 가져와 주세요.</p>}
          {nameTagAttachments.length > 0 && (
            <fieldset className="space-y-2 border-t border-gray-200 pt-3">
              <legend className="sr-only">명찰 부착 신청</legend>
              <p className="font-semibold">명찰 부착 신청{staff && ` · 1벌당 ${won(NAME_TAG_ATTACHMENT_PRICE)}`}</p>
              {nameTagAttachments.map(({ skuId, label, max, quantity }) => (
                <div className="flex items-center justify-between gap-2" key={skuId}>
                  <span>{label}</span>
                  <Stepper label={`${label} 명찰 부착 수량`} value={quantity} min={0} max={max}
                    onChange={(next) => saveDraft({
                      ...latestDraft.current,
                      nameTagAttachments: { ...latestDraft.current.nameTagAttachments, [skuId]: next },
                    })} />
                </div>
              ))}
            </fieldset>
          )}
        </section>
      )}

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" size="large" disabled={loading || products.length === 0}>{loading ? "주문 저장 중…" : "사이즈 확정"}</Button>
      {!staff && <ExchangeNoticeModal dialogRef={notice} onSubmit={submitOrder} />}
    </form>
  );
}
