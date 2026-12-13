"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, ChevronDown, Gift, Minus, Plus, X } from "lucide-react";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Button } from "@/components/ui/Button";
import { seasonLabel } from "@/lib/presentation";
import { MAX_EXTRA, restoreOrderDraft, type Draft, type DraftLine, type DraftRow } from "@/lib/order-draft";

// hidden: 학생 성별에 안 맞아 카드로는 안 보이고 교체 대상으로만 쓰는 품목
type Season = "WINTER" | "SUMMER";
type Product = { id: string; name: string; season: Season; price: number; supported: number; hidden: boolean; exchangeTo: string[]; skus: { id: string; size: string }[]; recommended?: string; alterations: { id: string; name: string; required: boolean }[] };

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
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

function Stepper({ value, min, onChange, label }: { value: number; min: number; onChange: (v: number) => void; label: string }) {
  const btn = "grid place-items-center w-9 h-9 rounded-lg border border-gray-200 bg-white text-gray-700 disabled:opacity-40";
  return (
    <div className="flex items-center gap-2" aria-label={label}>
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`${label} 줄이기`}><Minus className="w-4 h-4" /></button>
      <span className="w-6 text-center text-15 font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= MAX_EXTRA} aria-label={`${label} 늘리기`}><Plus className="w-4 h-4" /></button>
    </div>
  );
}

export function OrderCreateForm({ studentId, guardianId, products: all }: { studentId: string; guardianId: string; products: Product[] }) {
  const products = all.filter((p) => !p.hidden);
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
  const byId = new Map(all.map((p) => [p.id, p]));
  const update = (id: string, patch: Partial<DraftRow>) => {
    const current = latestDraft.current;
    saveDraft({ ...current, rows: { ...current.rows, [id]: { ...current.rows[id], ...patch } } });
  };
  const setMore = (id: string, i: number, patch: Partial<DraftLine> | null) =>
    update(id, { more: patch ? rows[id].more.map((l, j) => (j === i ? { ...l, ...patch } : l)) : rows[id].more.filter((_, j) => j !== i) });
  // 유료 수량 = 첫 사이즈 추가분 + 사이즈를 고른 다른 사이즈 줄
  const paidQty = (r: DraftRow) => r.extra + r.more.reduce((n, l) => n + (l.skuId ? l.qty : 0), 0);

  // 사이즈를 고른 카드만 주문에 들어간다
  const picked = products.filter((p) => rows[p.id].skuId);
  const extraTotal = picked.reduce((sum, p) => sum + paidQty(rows[p.id]) * (byId.get(rows[p.id].receive) ?? p).price, 0);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ready || loading) return;
    setError("");
    // 다른 탭의 필수 품목은 브라우저 required 검사에 안 걸려서 직접 확인하고 그 탭으로 옮긴다
    const missing = products.find((p) => p.supported > 0 && !rows[p.id].skuId);
    if (missing) {
      setTab(missing.season);
      return setError(`${seasonLabel[missing.season]} 탭의 ${missing.name} 사이즈를 선택해주세요.`);
    }
    // 선택 수선은 접혀 있을 수 있어 브라우저 required 대신 직접 확인한다
    const blank = picked.find((p) => Object.values(rows[p.id].alts).some((note) => !note.trim()));
    if (blank) {
      setTab(blank.season);
      return setError(`${blank.name}의 수선 추가에서 체크한 수선 내용을 적어주세요.`);
    }
    setLoading(true);
    // 첫 줄이 지원 수량을 받는다(서버가 품목별로 앞 줄부터 지원을 배정). 같은 사이즈 줄은 서버가 합친다.
    const items = picked.flatMap((p) => {
      const r = rows[p.id];
      const from = r.receive !== p.id ? { exchangedFromProductId: p.id } : {};
      return [{ skuId: r.skuId, qty: p.supported + r.extra }, ...r.more.filter((l) => l.skuId)]
        .filter((l) => l.qty > 0)
        .map((l) => ({ skuId: l.skuId, quantity: l.qty, alterations: Object.entries(r.alts).map(([id, note]) => ({ id, note })), ...from }));
    });
    let j: { id: string };
    try {
      j = await postJson("/api/orders", { idempotencyKey, studentId, items });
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
              <button key={s} type="button" role="tab" aria-selected={on} onClick={() => setTab(s)}
                className={`flex-1 px-4 py-2.5 -mb-px border-b-2 text-15 ${on ? "border-primary-900 font-semibold text-gray-900" : "border-transparent text-gray-500"}`}>
                {seasonLabel[s]}
                <span className={`ml-1.5 px-1.5 rounded-full text-11 tabular-nums ${on ? "bg-primary-900 text-white" : "bg-gray-100 text-gray-600"}`}>{done}/{list.length}</span>
              </button>
            );
          })}
        </div>
      )}
      {products.filter((p) => p.season === tab).map((p) => {
        const row = rows[p.id];
        // 교체하면 사이즈·추가 구입 가격은 바꾼 품목 기준, 지원 수량은 원래 품목(p) 기준
        const r = byId.get(row.receive) ?? p;
        const supported = p.supported > 0;
        const canExchange = supported && p.exchangeTo.some((id) => byId.has(id));
        return (
          <article key={p.id} className="flex flex-col gap-4 border border-gray-100 rounded-xl p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <b className="text-16 text-gray-900">{p.name}</b>
                {supported && <span className="text-11 font-semibold text-primary-500">필수</span>}
              </div>
              {supported ? (
                <p className="flex items-center gap-1.5 mt-1.5 text-13 font-semibold text-primary-600"><Gift className="w-4 h-4" /> 나라 지원 {p.supported}벌 무료</p>
              ) : (
                <p className="mt-1 text-13 text-gray-500">{won(p.price)} / 벌</p>
              )}
            </div>


            {canExchange && (
              <div className="flex flex-col gap-2">
                <span className="text-13 font-semibold text-gray-700">받을 품목</span>
                <Choice
                  label={`${p.name} 받을 품목`}
                  value={row.receive}
                  onChange={(v) => update(p.id, { receive: v, skuId: byId.get(v)?.recommended ?? "", more: [], alts: {} })}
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

            <label className="flex flex-col gap-2">
              <span className="text-13 font-semibold text-gray-700">사이즈{canExchange && row.receive !== p.id && <span className="font-normal text-gray-500"> ({r.name})</span>}</span>
              <select
                value={row.skuId}
                onChange={(e) => update(p.id, { skuId: e.target.value })}
                required={supported}
                className="h-11 px-3 border border-gray-200 rounded-lg bg-white text-15"
              >
                <option value="">{supported ? "사이즈를 선택해주세요" : "받지 않음"}</option>
                {r.skus.map((s) => <option key={s.id} value={s.id}>{s.size}{s.id === r.recommended ? " (추천)" : ""}</option>)}
              </select>
              {r.recommended && <span className="text-12 text-gray-500">키·몸무게 기준 추천 사이즈는 <b className="text-primary-600">{r.skus.find((s) => s.id === r.recommended)?.size}</b>예요. 입어 보고 바꿔도 돼요.</span>}
            </label>

            {row.skuId && (
              <>
                {supported ? (
                  <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-gray-050">
                    <div>
                      <p className="text-13 font-semibold text-gray-700">추가 구입 <span className="font-normal text-gray-500">(선택)</span></p>
                      <p className="mt-0.5 text-12 text-gray-500">더 필요하면 늘려주세요 · {won(r.price)}/벌</p>
                    </div>
                    <Stepper label={`${r.name} 추가 구입`} value={row.extra} min={0} onChange={(v) => update(p.id, { extra: v })} />
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-13 font-semibold text-gray-700">수량</span>
                    <Stepper label={`${r.name} 수량`} value={row.extra} min={1} onChange={(v) => update(p.id, { extra: v })} />
                  </div>
                )}

                {row.more.map((l, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <select
                      value={l.skuId} onChange={(e) => setMore(p.id, i, { skuId: e.target.value })} aria-label={`${r.name} 다른 사이즈 ${i + 1}`}
                      className="flex-1 min-w-0 h-10 px-3 border border-gray-200 rounded-lg bg-white text-14"
                    >
                      <option value="">사이즈 선택</option>
                      {r.skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
                    </select>
                    <Stepper label={`${r.name} 다른 사이즈 ${i + 1} 수량`} value={l.qty} min={1} onChange={(v) => setMore(p.id, i, { qty: v })} />
                    <button type="button" onClick={() => setMore(p.id, i, null)} aria-label={`${r.name} 다른 사이즈 ${i + 1} 빼기`} className="grid place-items-center w-9 h-9 text-gray-400"><X className="w-4 h-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => update(p.id, { more: [...row.more, { skuId: "", qty: 1 }] })} className="flex items-center justify-center gap-1 h-10 rounded-lg border border-dashed border-gray-300 text-13 text-gray-600">
                  <Plus className="w-4 h-4" /> 다른 사이즈 추가 구입
                </button>

                {r.alterations.length > 0 && (() => {
                  // 필수 수선은 늘 보이고, 선택 수선은 접어 둔다(필요한 사람만 펼쳐서 고른다)
                  const alt = (a: Product["alterations"][number]) => {
                    const on = a.required || a.id in row.alts;
                    return (
                      <div key={a.id} className="flex flex-col gap-1.5">
                        <label className="flex items-center gap-2 min-h-9 text-14 text-gray-700">
                          {a.required ? <span className="text-11 font-semibold text-primary-500">필수</span> : (
                            <input type="checkbox" className="w-4 h-4" checked={on}
                              onChange={(e) => update(p.id, { alts: e.target.checked ? { ...row.alts, [a.id]: "" } : Object.fromEntries(Object.entries(row.alts).filter(([id]) => id !== a.id)) })} />
                          )}
                          {a.name}
                        </label>
                        {on && (
                          <input
                            value={row.alts[a.id] ?? ""} onChange={(e) => update(p.id, { alts: { ...row.alts, [a.id]: e.target.value } })} required={a.required} maxLength={100}
                            placeholder={`${a.name} 수선 내용을 적어주세요`} aria-label={`${r.name} ${a.name} 수선 내용`}
                            className="h-10 px-3 border border-gray-200 rounded-lg bg-white text-14"
                          />
                        )}
                      </div>
                    );
                  };
                  const required = r.alterations.filter((a) => a.required);
                  const optional = r.alterations.filter((a) => !a.required);
                  const chosen = optional.filter((a) => a.id in row.alts).length;
                  return (
                    <div className="flex flex-col gap-2">
                      {required.length > 0 && <>
                        <span className="text-13 font-semibold text-gray-700">수선 <span className="font-normal text-gray-500">(예: 2cm 줄임)</span></span>
                        {required.map(alt)}
                      </>}
                      {optional.length > 0 && (
                        <details className="group rounded-lg border border-gray-100">
                          <summary className="flex items-center justify-between gap-2 px-3 min-h-10 text-13 text-gray-700 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                            <span>수선 추가 <span className="text-gray-500">(선택{chosen > 0 ? ` · ${chosen}개` : ""})</span></span>
                            <ChevronDown className="w-4 h-4 text-gray-400 transition-transform group-open:rotate-180" />
                          </summary>
                          <div className="flex flex-col gap-2 px-3 pb-3">{optional.map(alt)}</div>
                        </details>
                      )}
                    </div>
                  );
                })()}

                <p className="flex justify-between pt-3 border-t border-gray-100 text-13 text-gray-600">
                  <span>{supported ? `지원 ${p.supported}벌${paidQty(row) > 0 ? ` + 추가 ${paidQty(row)}벌` : ""}` : `${paidQty(row)}벌`}</span>
                  <b className="text-gray-900">{won(paidQty(row) * r.price)}</b>
                </p>
              </>
            )}
          </article>
        );
      })}
      {products.length === 0 && <p className="text-14 text-gray-500">학교에 등록된 판매 상품이 없습니다. 매장에 문의해주세요.</p>}

      {picked.length > 0 && (
        <section className="flex flex-col gap-1.5 p-4 rounded-xl bg-gray-050 text-14 text-gray-600">
          <p className="flex justify-between"><span>추가 구입</span><span>{won(extraTotal)}</span></p>
          <p className="flex justify-between pt-2 mt-1 border-t border-gray-200 text-16 font-bold text-gray-900"><span>결제 예정 금액</span><span>{won(extraTotal)}</span></p>
          <p className="text-12 text-gray-500">나라 지원분은 결제 금액에 포함되지 않아요.</p>
        </section>
      )}

      {error && <ErrorMessage>{error}</ErrorMessage>}
      <Button type="submit" size="large" disabled={loading || products.length === 0}>{loading ? "주문 저장 중..." : "주문 확정 요청"}</Button>
    </form>
  );
}
