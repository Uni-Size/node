"use client";
import type { RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { ModalActions, ModalDialog } from "@/components/ui/ModalDialog";

// 학부모가 사이즈 확정을 누르면 주문 저장 전에 띄운다. 제출을 눌러야 저장된다.
export function ExchangeNoticeModal({ dialogRef, onSubmit }: { dialogRef: RefObject<HTMLDialogElement | null>; onSubmit: () => void }) {
  return (
    <ModalDialog dialogRef={dialogRef} title="사이즈 확정 전 확인해주세요" onClose={() => {}}>
      <ul className="list-disc space-y-2 pl-4 text-14 leading-relaxed text-gray-700 break-keep">
        <li><b>사이즈 교환</b>은 사이즈 측정 기간 내에 예약하신 품목에 한해 어플에서 가능합니다.</li>
        <li><b>품목 추가·환불</b>은 사이즈 측정 기간 내에 매장에 방문해주세요.</li>
        <li>교복 신규 주문은 신입생 사이즈 측정 기간에만 들어가므로, 이후에는 교복 구입이 어려울 수 있어요. 추후 방문하실 때는 <b>구입하실 품목의 사이즈가 매장에 있는지 먼저 확인</b>하신 뒤 방문해주세요.</li>
      </ul>
      <ModalActions>
        <Button type="button" variant="outline" size="small" onClick={() => dialogRef.current?.close()}>취소</Button>
        <Button type="button" size="small" onClick={() => { dialogRef.current?.close(); onSubmit(); }}>제출</Button>
      </ModalActions>
    </ModalDialog>
  );
}
