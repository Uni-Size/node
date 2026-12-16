"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import type { PaymentState } from "@/lib/orders";
import { PAYMENT_METHODS, paymentStateLabel, paymentVariant, REFUND_METHODS, selectClass } from "@/lib/presentation";
import { Badge } from "@/components/ui/Badge";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { LOCKED_TITLE, useEditLocked } from "@/components/edit-lock";

type Entry = { id: string; amount: number; method: string; note: string | null; paidAt: string; by: string | null };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const primary = "px-3 py-2 rounded-md bg-primary-900 text-white text-13 font-semibold whitespace-nowrap disabled:opacity-50";

// 카운터에서 결제를 기록(또는 학부모의 결제 확인 내역을 조회)하고 환불을 기록한다.
// 마지막 기록은 잘못 눌렀을 때 되돌릴 수 있다(화면 안에서 한 번 더 확인).
export function PaymentPanel({ orderId, total, paid, balance, state, entries, revertable }: {
  orderId: string; total: number; paid: number; balance: number; state: PaymentState; entries: Entry[]; revertable: boolean;
}) {
  const router = useRouter();
  const locked = useEditLocked();
  const [method, setMethod] = useState<string>(REFUND_METHODS[0]);
  const [payMethod, setPayMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  async function run(url: string, body?: unknown, httpMethod?: "DELETE") {
    setSaving(true);
    setError("");
    try {
      await postJson(url, body, httpMethod);
      setNote(""); setConfirming(false);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const last = entries.at(-1);
  return (
    <section className="p-4 bg-white border border-gray-200 rounded-xl">
      <div className="flex items-center justify-between">
        <h2 className="text-16 font-semibold text-gray-900">결제</h2>
        <Badge size="small" variant={paymentVariant[state]}>{paymentStateLabel[state]}</Badge>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[["결제 금액", won(total)], ["받은 금액", won(paid)], [balance < 0 ? "환불할 금액" : "남은 금액", won(Math.abs(balance))]].map(([k, v], n) => (
          <div key={k} className={`py-2 rounded-lg ${n === 2 && balance !== 0 ? (balance > 0 ? "bg-primary-050 text-primary-700" : "bg-red-050 text-red-600") : "bg-gray-050 text-gray-900"}`}>
            <dt className="text-11 text-gray-500">{k}</dt><dd className="text-15 font-bold">{v}</dd>
          </div>
        ))}
      </dl>

      {state === "NONE" && <p className="mt-3 p-3 rounded-lg bg-gray-050 text-13 text-gray-700">0원 주문이에요(전부 나라 지원). <b>결제 단계 없이</b> 준비가 끝나면 바로 수령할 수 있어요.</p>}
      {state === "AWAITING" && (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-13 text-gray-500">현장에서 결제를 받으면 <b>결제 완료 처리</b>를 눌러주세요. 학부모가 주문 화면에서 직접 확인해도 돼요.</p>
          <div className="flex gap-2">
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} aria-label="결제 방법" className={selectClass.replace("w-full", "w-32")}>
              {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
            <button type="button" onClick={() => run(`/api/orders/${orderId}/payment`, { method: payMethod, amount: balance })} disabled={busy || locked} title={locked ? LOCKED_TITLE : undefined} className={`flex-1 ${primary}`}>
              {busy ? "처리 중" : `결제 완료 처리 (${won(balance)})`}
            </button>
          </div>
        </div>
      )}
      {state === "REFUND" && (
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex gap-2">
            <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="환불 방법" className={selectClass.replace("w-full", "w-32")}>
              {REFUND_METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="환불 내용 (예: 바지 1벌 반품)" aria-label="환불 내용" className="flex-1 h-9 px-3 text-13 border border-gray-200 rounded-lg" />
          </div>
          <button type="button" onClick={() => run(`/api/orders/${orderId}/refund`, { method, note })} disabled={busy || locked || !note.trim()} title={locked ? LOCKED_TITLE : undefined} className={primary}>
            {busy ? "처리 중" : `환불 기록 (${won(-balance)})`}
          </button>
        </div>
      )}
      {error && <div className="mt-2"><ErrorMessage compact>{error}</ErrorMessage></div>}

      {entries.length > 0 && (
        <ul className="mt-4 pt-3 border-t border-gray-100 space-y-1.5 text-12 text-gray-600">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center gap-2">
              <span className="text-gray-400 whitespace-nowrap">{new Date(e.paidAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              <b className={e.amount < 0 ? "text-red-600" : "text-gray-900"}>{e.amount < 0 ? `환불 ${won(-e.amount)}` : `결제 ${won(e.amount)}`}</b>
              <span className="truncate">{[e.method, e.note, e.by].filter(Boolean).join(" · ")}</span>
              {revertable && e.id === last?.id && (confirming
                ? <span className="ml-auto flex gap-2 whitespace-nowrap"><button type="button" onClick={() => run(`/api/payments/${e.id}`, undefined, "DELETE")} disabled={busy} className="text-red-600 font-semibold">되돌리기</button><button type="button" onClick={() => setConfirming(false)} className="text-gray-500">취소</button></span>
                : <button type="button" onClick={() => setConfirming(true)} className="ml-auto text-gray-400 hover:underline whitespace-nowrap">잘못 눌렀어요</button>)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
