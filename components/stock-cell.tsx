"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/api";
import { ErrorMessage } from "@/components/ui/ErrorMessage";

export type Stock = { onHand: number; reserved: number };
// edit가 있으면 칸을 눌러 보유 수량을 고칠 수 있다(합계 칸은 없음).
type Edit = { skuId: string; version: number; label: string };

// 가용 = 보유 − 예약. 예약은 재고가 있을 때만 잡히고 보유는 예약보다 적게 못 바꾸므로(DB CHECK) 음수가 되지 않는다.
const tone = (n: number) => (n <= 0 ? "bg-yellow-050 text-yellow-700" : "text-gray-900");
const td = "p-0 text-center border-b border-l border-gray-100";
// 보기·수정 모드가 같은 크기의 상자를 쓴다 → 수정 중에도 행 높이·열 너비가 변하지 않는다.
const box = "flex flex-col items-center justify-center w-full h-14 px-2";
const line1 = "flex items-center justify-center h-6";
const line2 = "flex items-center justify-center gap-1.5 h-4 text-11 leading-4 whitespace-nowrap";

export function StockCell({ stock, edit }: { stock?: Stock; edit?: Edit }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // 저장 후 새 데이터가 화면에 올 때까지 수정 상태를 유지 → 옛 숫자가 잠깐 보이는 깜빡임 방지
  const [refreshing, startTransition] = useTransition();
  const busy = saving || refreshing;

  if (!stock) return <td className={`${td} text-gray-300`}><div className={box}>·</div></td>;
  const n = stock.onHand - stock.reserved;
  const view = (
    <>
      <b className={`${line1} text-15 font-bold`}>{n}</b>
      <small className={`${line2} opacity-75`}>{stock.onHand} / {stock.reserved}</small>
    </>
  );
  if (!edit) return <td className={`${td} ${tone(n)}`}><div className={box}>{view}</div></td>;

  const close = () => { setEditing(false); setError(""); };
  async function save(form: HTMLFormElement) {
    const onHand = new FormData(form).get("onHand");
    setSaving(true);
    setError("");
    try {
      await postJson(`/api/skus/${edit!.skuId}/inventory`, { onHand, version: edit!.version }, "PATCH");
      startTransition(() => { setEditing(false); router.refresh(); });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (editing)
    return (
      <td className={`${td} bg-primary-050`}>
        <form className={box} onSubmit={(e) => { e.preventDefault(); save(e.currentTarget); }}>
          <span className={line1}>
            <input
              name="onHand" type="number" min={stock.reserved} max={100000} required autoFocus defaultValue={stock.onHand} readOnly={busy}
              aria-label={`${edit.label} 보유 수량`}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => { if (e.key === "Escape" && !busy) close(); }}
              className="w-12 h-6 px-1 text-center text-14 font-bold border border-primary-300 rounded bg-white focus:outline-none focus:border-primary-500 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </span>
          <span className={line2}>
            {busy ? <span className="text-gray-500">저장 중</span> : (
              <>
                <button type="submit" className="font-semibold text-primary-600 hover:underline">저장</button>
                <button type="button" onClick={close} className="text-gray-500 hover:underline">취소</button>
              </>
            )}
          </span>
        </form>
        {/* 에러는 표 밖에 띄워 칸 크기를 건드리지 않는다 */}
        {error && (
          <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 w-max max-w-[90vw] shadow-lg text-left">
            <ErrorMessage>{edit.label}: {error}</ErrorMessage>
          </div>
        )}
      </td>
    );

  return (
    <td className={`${td} ${tone(n)}`}>
      <button
        type="button" onClick={() => setEditing(true)} title="눌러서 보유 수량 수정"
        aria-label={`${edit.label} 가용 ${n}, 보유 ${stock.onHand}, 예약 ${stock.reserved}. 보유 수량 수정`}
        className={`${box} cursor-pointer hover:ring-2 hover:ring-inset hover:ring-primary-300 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-500`}
      >
        {view}
      </button>
    </td>
  );
}
