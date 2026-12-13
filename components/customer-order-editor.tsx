"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

type Size = { id: string; size: string };
type Line = { id: string; name: string; skuId: string; quantity: number; skus: Size[] };
const select = "h-10 px-3 text-14 border border-gray-200 rounded-lg bg-white";
const button = "px-3 py-2 rounded-lg bg-primary-900 text-white text-13 font-semibold disabled:opacity-50";

// 학부모: 측정 기간에 받아가기 전 품목의 사이즈 변경. 수량 변경(추가 포함)은 결제 때문에 매장에서.
export function CustomerOrderEditor({ orderId, lines }: { orderId: string; lines: Line[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const loading = busy || refreshing;

  async function send(url: string, body: object) {
    setBusy(true);
    setError("");
    try {
      await postJson(url, body);
      startTransition(() => router.refresh());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-2.5 bg-white p-6">
      <h2 className="text-16 font-bold text-gray-900">사이즈 변경</h2>
      <b className="mt-3 block text-14 font-semibold text-gray-900">수량 및 사이즈 변경</b>
      <p className="mt-1 text-13 text-gray-500 break-keep">측정기간 중에는 수량 및 사이즈를 변경할 수 있어요. 수량변경은 매장에 문의/ 사이즈 변경은 하단에 직접 사이즈를 변경해주세요.</p>
      <p className="mt-2 text-13 text-gray-500 break-keep">측정기간 이후에는 주문제작으로 인해 수량 및 사이즈를 변경할수 없어요.</p>

      {lines.length > 0 && (
        <ul className="mt-5 flex flex-col gap-2.5">
          {lines.map((l) => {
            const chosen = sizes[l.id] ?? l.skuId;
            return (
              <li key={l.id} className="flex items-center gap-2">
                <span className="flex-1 text-14 text-gray-900">{l.name} <small className="text-gray-500">× {l.quantity}</small></span>
                <select value={chosen} onChange={(e) => setSizes({ ...sizes, [l.id]: e.target.value })} aria-label={`${l.name} 사이즈`} className={select}>
                  {l.skus.map((s) => <option key={s.id} value={s.id}>{s.size}</option>)}
                </select>
                <button type="button" disabled={chosen === l.skuId || loading} onClick={() => send(`/api/orders/${orderId}/exchange`, { itemId: l.id, skuId: chosen })} className={button}>변경</button>
              </li>
            );
          })}
        </ul>
      )}

      {error && <div className="mt-3"><ErrorMessage>{error}</ErrorMessage></div>}
    </section>
  );
}
