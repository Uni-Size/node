"use client";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, ChevronDown, Minus, Plus, X } from "lucide-react";
import { postJson } from "@/lib/api";
import { badAlterationNote, isLengthAlteration } from "@/lib/alteration";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Button } from "@/components/ui/Button";
import { seasonLabel } from "@/lib/presentation";
import { MAX_NAME_TAG_BUNDLES, NAME_TAG_ATTACHMENT_PRICE } from "@/lib/name-tags";
import { MAX_EXTRA, restoreOrderDraft, type Draft, type DraftLine, type DraftRow } from "@/lib/order-draft";

// hidden: 학생 성별에 안 맞아 카드로는 안 보이고 교체 대상으로만 쓰는 품목
type Season = "WINTER" | "SUMMER";
type Product = { id: string; name: string; season: Season; price: number; nameTagRequired: boolean; supported: number; sharedSupport: boolean; hidden: boolean; exchangeTo: string[]; skus: { id: string; size: string }[]; recommended?: string; alterations: { id: string; name: string; required: boolean }[]; purchaseOf?: string };

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const sizeSelectClass = "min-h-10 w-full min-w-0 rounded-md border border-gray-200 bg-white px-2 text-14";
const missingAlteration = (product: Product, row: DraftRow) =>
  product.alterations.find((a) => (a.required || a.id in row.alts) && badAlterationNote(a.name, row.alts[a.id]?.trim() ?? ""));
// 받침에 맞는 '로/으로' (ㄹ 받침은 '로'): 바지로, 생활복으로, 교복바지로
const ro = (word: string) => { const c = word.charCodeAt(word.length - 1) - 0xac00; const j = c >= 0 && c <= 11171 ? c % 28 : 0; return `${word}${j === 0 || j === 8 ? "로" : "으로"}`; };

// 두 개 중 하나 고르는 버튼 묶음. 고른 쪽이 눈에 띄게 보여서 "다른 선택지가 있다"는 걸 바로 알 수 있다.
function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: React.ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`flex items-center justify-center gap-1.5 min-h-11 px-3 rounded-lg border text-14 transition-colors ${on ? "border-primary-500 bg-primary-050 text-primary-700 font-semibold" : "border-gray-200 bg-white text-gray-600"}`}
          >
            {on && <Check className="w-4 h-4 shrink-0" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Stepper({ value, min, max = MAX_EXTRA, onChange, label, disabled = false }: {
  value: number; min: number; max?: number; onChange: (v: number) => void; label: string; disabled?: boolean;
}) {
  const btn = "grid size-7 shrink-0 place-items-center rounded-md border border-gray-200 bg-white text-gray-700 disabled:opacity-40";
  return (
    <div role="group" className="mt-1.5 flex max-w-24 items-center justify-between gap-0.5" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={disabled || value <= min} aria-label={`${label} 줄이기`}><Minus className="w-4 h-4" /></button>
      <span className={`text-center text-13 font-semibold tabular-nums ${disabled ? "text-gray-400" : ""}`} aria-live="polite">{value}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={disabled || value >= max} aria-label={`${label} 늘리기`}><Plus className="w-4 h-4" /></button>
    </div>
  );
}

export function OrderCreateForm({ studentId, guardianId, products: catalog, nameTagsEnabled, nameTagBundle }: { studentId: string; guardianId: string; products: Product[]; nameTagsEnabled: boolean; nameTagBundle: { size: number; price: number } }) {
  const all = useMemo(() => [
    ...catalog,
    ...catalog.filter((p) => p.sharedSupport && p.supported > 0 && !p.hidden).map((p) => ({
      ...p, id: `purchase:${p.id}`, purchaseOf: p.id, supported: 0, exchangeTo: [],
    })),
  ], [catalog]);
  const router = useRouter();
  const [error, setError] = useState("");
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
    !supportedReceipts.has(p.purchaseOf ?? p.id) || Boolean(rows[p.id].skuId)));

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

  function saveDraft(next: Draft) {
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
  const byId = new Map(all.map((p) => [p.id, p]));
  const update = (id: string, patch: Partial<DraftRow>) => {
    const current = latestDraft.current;
    saveDraft({ ...current, rows: { ...current.rows, [id]: { ...current.rows[id], ...patch } } });
  };
  const setMore = (id: string, i: number, patch: Partial<DraftLine> | null) =>
    update(id, { more: patch ? rows[id].more.map((l, j) => (j === i ? { ...l, ...patch } : l)) : rows[id].more.filter((_, j) => j !== i) });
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

  // 사이즈를 고른 카드만 주문에 들어간다
  const picked = products.filter((p) => rows[p.id].skuId);
  const extraTotal = picked.reduce((sum, p) => sum + paidQty(rows[p.id]) * (byId.get(rows[p.id].receive) ?? p).price, 0);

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
  const nameTagAttachments = [...selectedNameTagItems]
    .filter(([skuId]) => nameTagSkus.get(skuId)?.required)
    .map(([skuId, max]) => ({
      skuId, max, label: nameTagSkus.get(skuId)!.label,
      quantity: Math.min(max, 20, draft.nameTagAttachments?.[skuId] ?? 0),
    }));
  const bundleQty = nameTagsEnabled && nameTagBundle.size > 0 ? draft.nameTagBundleQty ?? 0 : 0;
  const bundleTotal = bundleQty * nameTagBundle.price;
  const showNameTags = nameTagsEnabled && (nameTagBundle.size > 0 || nameTagRequirements.length > 0 || nameTagAttachments.length > 0);
  const attachmentTotal = nameTagAttachments.reduce((sum, line) => sum + line.quantity * NAME_TAG_ATTACHMENT_PRICE, 0);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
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
      const alteration = missingAlteration(byId.get(row.receive) ?? blank, row);
      requestAnimationFrame(() => document.getElementById(`alteration-${blank.id}-${alteration?.id}`)?.focus());
      return setError(alteration && isLengthAlteration(alteration.name) ? `${blank.name}의 ${alteration.name}은 총 길이를 인치(inch) 숫자로 적어주세요.` : `${blank.name}의 수선 내용을 적어주세요.`);
    }
    setLoading(true);
    let j: { id: string };
    try {
      j = await postJson("/api/orders", { idempotencyKey, studentId, items, nameTagBundleQty: bundleQty,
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
    router.replace(`/order/${j.id}`);
  }

  if (!ready) return <p role="status" className="mt-6 text-14 text-gray-500">사이즈 입력 내용을 불러오는 중이에요.</p>;

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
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
        <div className="rounded-xl border border-gray-200">
          <table className="w-full table-fixed">
            <caption className="sr-only">{seasonLabel[tab]} 품목과 사이즈</caption>
            <colgroup><col className="w-[36%]" /><col className="w-[32%]" /><col className="w-[32%]" /></colgroup>
            <thead className="text-12 text-gray-600">
              <tr className="border-b border-gray-200 bg-gray-050">
                <th scope="col" className="rounded-tl-xl px-2 py-2.5 font-semibold">품목</th>
                <th scope="col" className="px-1 py-2.5 font-semibold">사이즈·수량</th>
                <th scope="col" className="rounded-tr-xl px-2 py-2.5 font-semibold">금액</th>
              </tr>
            </thead>
            <tbody>
              {products.filter((p) => p.season === tab).map((p) => {
                const row = rows[p.id];
                // 교체하면 사이즈·추가 구입 가격은 바꾼 품목 기준, 지원 수량은 원래 품목(p) 기준
                const r = byId.get(row.receive) ?? p;
                const supported = p.supported > 0;
                const recommendedSize = r.skus.find((sku) => sku.id === r.recommended)?.size;
                const canExchange = supported && p.exchangeTo.some((id) => byId.has(id));
                const open = expanded === p.id;
                const detailId = `order-options-${p.id}`;
                const toggleId = `${detailId}-toggle`;
                const hasSize = Boolean(row.skuId);
                const optionsEnabled = canExchange || hasSize;
                const showAlterations = hasSize && r.alterations.length > 0;
                const detailLabel = canExchange ? "교체·다른 사이즈 추가" : "다른 사이즈 추가";
                const extras = new Map<string, number>();
                if (hasSize) {
                  if (supported && row.extra > 0) extras.set(row.skuId, row.extra);
                  for (const line of row.more) {
                    if (line.skuId) extras.set(line.skuId, (extras.get(line.skuId) ?? 0) + line.qty);
                  }
                }
                const extraSizes = r.skus.filter((sku) => extras.has(sku.id));
                const freeSize = supported ? r.skus.find((sku) => sku.id === row.skuId) : undefined;
                return (
                  <Fragment key={p.id}>
                    <tr className={`align-top ${showAlterations ? "" : "border-b border-gray-100 last:border-b-0"} ${open ? "bg-primary-050" : "focus-within:bg-primary-050"}`}>
                      <th scope="row" className={`break-keep px-2 py-3 text-13 font-semibold text-gray-900 ${open ? "shadow-[inset_3px_0_0_var(--color-primary-500)]" : ""}`}>
                        {r.name}
                        <span className="mt-1 block text-11 font-normal text-gray-500">
                          {supported ? (freeSize ? (p.sharedSupport ? "바지·치마 공통 지원" : "지원 품목") :
                            (p.sharedSupport ? "바지·치마 중 " : "지원 ") + `${p.supported}벌 무료`) :
                            p.sharedSupport ? "추가 구입" : "선택 구입"}
                          {" · "}<span className="whitespace-nowrap text-[10px]">{won(r.price)}/벌</span>
                        </span>
                      </th>
                      <td className="px-1 py-3">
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
                          className={`${sizeSelectClass} ${hasSize ? "text-gray-900" : "text-gray-500"}`}
                        >
                          <option value="">{recommendedSize ? `추천 ${recommendedSize}` : supported ? "선택" : "미선택"}</option>
                          {r.skus.map((s) => <option key={s.id} value={s.id} className="text-gray-900">{s.size}{s.id === r.recommended ? " (추천)" : ""}</option>)}
                        </select>
                        <Stepper label={`${r.name} ${supported ? "지원 포함" : "구입"} 수량`}
                          value={hasSize ? p.supported + row.extra : 0} min={p.supported || 1} max={p.supported + MAX_EXTRA}
                          onChange={(quantity) => update(p.id, { extra: quantity - p.supported })} disabled={!hasSize} />
                      </td>
                      <td className="relative px-2 pb-3 pt-8 align-bottom">
                        <span className="absolute inset-x-2 top-3 whitespace-nowrap text-12 font-semibold tabular-nums text-gray-900">
                          {won(hasSize ? paidQty(row) * r.price : 0)}
                        </span>
                        <div className={`inline-flex max-w-full flex-col rounded-md border align-top ${open ? "border-primary-500 bg-primary-050 text-primary-700" : "border-gray-200 bg-white text-primary-900"}`}>
                          {(freeSize || extraSizes.length > 0) && (
                            <ul aria-label="선택한 사이즈와 수량" className="space-y-0.5 border-b border-current/15 px-1.5 py-1.5 text-11 font-medium tabular-nums">
                              {freeSize && <li>무료 {freeSize.size} · {p.supported}벌</li>}
                              {extraSizes.map((sku) => <li key={sku.id}>추가 {sku.size} · {extras.get(sku.id)}벌</li>)}
                            </ul>
                          )}
                          <button id={toggleId} type="button" disabled={!optionsEnabled} onClick={() => {
                            if (open) {
                              changeExpanded(null);
                              return;
                            }
                            if (hasSize) {
                              if (row.more.length === 0) update(p.id, { more: [{ skuId: "", qty: 1 }] });
                              focusExtraSize.current = p.id;
                            }
                            changeExpanded(p.id);
                          }}
                            aria-label={`${r.name} ${detailLabel}`}
                            aria-expanded={open} aria-controls={open ? detailId : undefined}
                            className="flex min-h-8 items-center justify-center gap-1 rounded-md px-1.5 text-center text-12 leading-tight disabled:opacity-40">
                            {detailLabel} <ChevronDown aria-hidden="true" className={`size-3.5 shrink-0 ${open ? "rotate-180" : ""}`} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {showAlterations && r.alterations.map((a, index) => {
                      const on = a.required || a.id in row.alts;
                      const inputId = `alteration-${p.id}-${a.id}`;
                      const last = index === r.alterations.length - 1;
                      const padding = last ? "pb-3" : "pb-1.5";
                      return (
                        <tr key={a.id} className={`${last ? "border-b border-gray-100" : ""} ${open ? "bg-primary-050" : ""}`}>
                          <th scope="row" className={`px-2 font-normal ${padding} ${open ? "shadow-[inset_3px_0_0_var(--color-primary-500)]" : ""}`}>
                            <label htmlFor={a.required ? inputId : `${inputId}-enabled`} className="flex min-h-8 items-center justify-center gap-1.5 text-12 text-gray-700">
                              {a.required ? <span className="text-11 font-semibold text-primary-700">필수</span> : (
                                <input id={`${inputId}-enabled`} type="checkbox" className="size-4 shrink-0" checked={on}
                                  onChange={(e) => update(p.id, { alts: e.target.checked ? { ...row.alts, [a.id]: "" } : Object.fromEntries(Object.entries(row.alts).filter(([id]) => id !== a.id)) })} />
                              )}
                              {a.name}
                            </label>
                          </th>
                          <td colSpan={2} className={`pl-1 pr-2 ${padding}`}>
                            {on && (
                              isLengthAlteration(a.name) ? (
                                <span className="flex items-center gap-1.5">
                                  <input id={inputId} type="number" inputMode="decimal" min={10} max={60} step={0.5} value={row.alts[a.id] ?? ""}
                                    onChange={(e) => update(p.id, { alts: { ...row.alts, [a.id]: e.target.value } })}
                                    placeholder="총 길이 예: 38" aria-label={`${r.name} ${a.name} 총 길이(인치)`} aria-required={on}
                                    className="h-8 w-full min-w-0 rounded-md border border-gray-200 bg-white px-2 text-13" />
                                  <span className="shrink-0 text-12 text-gray-600">inch</span>
                                </span>
                              ) : (
                                <input id={inputId} value={row.alts[a.id] ?? ""} maxLength={100}
                                  onChange={(e) => update(p.id, { alts: { ...row.alts, [a.id]: e.target.value } })}
                                  placeholder="예: 1cm 줄임" aria-label={`${r.name} ${a.name} 수선 내용`} aria-required={on}
                                  className="h-8 w-full min-w-0 rounded-md border border-gray-200 bg-white px-2 text-13" />
                              )
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {open && optionsEnabled && (
                      <tr className="border-b border-gray-100 last:border-b-0">
                        <td colSpan={3} id={detailId} className="bg-primary-050 px-3 pb-4 pt-3 shadow-[inset_3px_0_0_var(--color-primary-500)]">
                          <div role="region" aria-label={`${r.name} 상세 옵션`} className="flex flex-col gap-3">
                            {canExchange && (
                              <div className="flex flex-col gap-2">
                                <span className="text-13 font-semibold text-gray-700">받을 품목</span>
                                <Choice
                                  label={`${p.name} 받을 품목`}
                                  value={row.receive}
                                  onChange={(v) => update(p.id, { receive: v, skuId: "", more: [], alts: {} })}
                                  options={[
                                    { value: p.id, label: p.name },
                                    ...p.exchangeTo.filter((id) => byId.has(id)).map((id) => ({ value: id, label: <><ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />{ro(byId.get(id)!.name)} 변경</> })),
                                  ]}
                                />
                                <p className="text-12 text-gray-500">
                                  {row.receive === p.id ? `원하면 ${ro(p.exchangeTo.map((id) => byId.get(id)?.name).filter(Boolean).join(", "))} 바꿔 받을 수 있어요. 지원은 그대로 적용돼요.` : `${p.name} 대신 ${ro(r.name)} 받아요. 지원 ${p.supported}벌은 그대로 무료예요.`}
                                </p>
                              </div>
                            )}

                            {row.skuId && (
                              <>
                                {row.more.map((l, i) => (
                                  <div key={i} className="-mx-3 grid grid-cols-[36%_32%_32%] items-start">
                                    <span className="px-2 pt-2.5 text-13 font-medium text-gray-700">추가 사이즈 {i + 1}</span>
                                    <div className="px-1">
                                      <select
                                        value={l.skuId} onChange={(e) => setMore(p.id, i, { skuId: e.target.value })} aria-label={`${r.name} 다른 사이즈 ${i + 1}`}
                                        className={sizeSelectClass}
                                        ref={i === 0 ? (select) => {
                                          if (select && focusExtraSize.current === p.id) {
                                            focusExtraSize.current = null;
                                            select.focus();
                                          }
                                        } : undefined}
                                      >
                                        <option value="">선택</option>
                                        {r.skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
                                      </select>
                                      <Stepper label={`${r.name} 다른 사이즈 ${i + 1} 수량`} value={l.skuId ? l.qty : 0}
                                        min={1} disabled={!l.skuId} onChange={(v) => setMore(p.id, i, { qty: v })} />
                                    </div>
                                    <button type="button" onClick={() => setMore(p.id, i, null)} aria-label={`${r.name} 다른 사이즈 ${i + 1} 빼기`} className="mr-2 grid size-10 place-items-center justify-self-end rounded-md text-gray-500 hover:bg-gray-100"><X className="w-4 h-4" /></button>
                                  </div>
                                ))}
                                <button type="button" onClick={() => update(p.id, { more: [...row.more, { skuId: "", qty: 1 }] })} className="inline-flex min-h-8 items-center gap-1 self-start rounded-md border border-gray-200 bg-white px-2.5 text-12 font-medium text-primary-900">
                                  <Plus className="size-3.5" /> 다른 사이즈 추가
                                </button>

                              </>
                            )}
                            {row.skuId && (
                              <Button type="button" size="small" className="min-h-11 text-14!" onClick={() => {
                                changeExpanded(null);
                                document.getElementById(toggleId)?.focus();
                              }}>
                                선택 완료
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {products.length === 0 && <p className="text-14 text-gray-500">학교에 등록된 판매 상품이 없습니다. 매장에 문의해주세요.</p>}

      {products.length > 0 && showNameTags && (
        <section className="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 text-14 text-gray-700">
          <h2 className="text-16 font-semibold text-gray-900">명찰</h2>
          {nameTagBundle.size > 0 && (
            <div className="flex items-center justify-between gap-2">
              <div>
                <b>명찰 공동구매</b>
                <p className="text-13 text-gray-500">한 묶음 {nameTagBundle.size}개 · {won(nameTagBundle.price)}</p>
              </div>
              <Stepper label="명찰 묶음 수량" value={bundleQty} min={0} max={MAX_NAME_TAG_BUNDLES}
                onChange={(quantity) => saveDraft({ ...latestDraft.current, nameTagBundleQty: quantity })} />
            </div>
          )}
          {nameTagRequirements.length > 0 && (
            <div>
              <p className="font-semibold">학교 규정상 명찰 부착이 필요한 품목</p>
              <ul className="list-disc pl-5">
                {nameTagRequirements.map((skuId) => <li key={skuId}>{nameTagSkus.get(skuId)!.label}</li>)}
              </ul>
              {bundleQty === 0 && <p className="mt-1 break-keep">명찰은 다른 곳에서 준비해도 됩니다.</p>}
            </div>
          )}
          {bundleQty === 0 && attachmentTotal > 0 && <p className="break-keep">부착에 사용할 명찰을 매장에 가져와 주세요.</p>}
          {nameTagAttachments.length > 0 && (
            <fieldset className="space-y-2 border-t border-gray-200 pt-3">
              <legend className="sr-only">명찰 부착 신청</legend>
              <p className="font-semibold">명찰 부착 신청 · 1벌당 {won(NAME_TAG_ATTACHMENT_PRICE)}</p>
              {nameTagAttachments.map(({ skuId, label, max, quantity }) => (
                <div className="flex items-center justify-between gap-2" key={skuId}>
                  <span>{label}</span>
                  <Stepper label={`${label} 명찰 부착 수량`} value={quantity} min={0} max={Math.min(max, 20)}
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

      {products.length > 0 && (
        <section className="flex flex-col gap-1.5 p-4 rounded-xl bg-gray-050 text-14 text-gray-600">
          <p className="flex justify-between"><span>추가 구입</span><span>{won(extraTotal)}</span></p>
          {bundleQty > 0 && <p className="flex justify-between"><span>명찰 {bundleQty}묶음</span><span>{won(bundleTotal)}</span></p>}
          {attachmentTotal > 0 && <p className="flex justify-between"><span>명찰 부착</span><span>{won(attachmentTotal)}</span></p>}
          <p className="flex justify-between pt-2 mt-1 border-t border-gray-200 text-16 font-bold text-gray-900"><span>결제 예정 금액</span><span>{won(extraTotal + bundleTotal + attachmentTotal)}</span></p>
          <p className="text-12 text-gray-500">나라 지원분은 결제 금액에 포함되지 않아요.</p>
        </section>
      )}

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" size="large" disabled={loading || products.length === 0}>{loading ? "주문 저장 중..." : "사이즈 확정"}</Button>
    </form>
  );
}
