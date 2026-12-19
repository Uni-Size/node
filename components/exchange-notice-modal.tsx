"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ModalActions, ModalDialog, openModal } from "@/components/ui/ModalDialog";

// 사이즈 확정 직후(주문서가 ?confirmed=1로 넘겨줌) 한 번 띄운다. 닫으면 표시를 지워 새로고침해도 다시 뜨지 않는다.
export function ExchangeNoticeModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => openModal(dialog.current), []);
  return (
    <ModalDialog dialogRef={dialog} title="사이즈 측정이 완료됐어요" onClose={() => router.replace(pathname, { scroll: false })}>
      <ul className="list-disc space-y-2 pl-4 text-14 leading-relaxed text-gray-700 break-keep">
        <li><b>사이즈 교환</b>은 사이즈 측정 기간 내에 예약하신 품목에 한해 어플에서 가능합니다.</li>
        <li><b>품목 추가·환불</b>은 사이즈 측정 기간 내에 매장에 방문해주세요.</li>
        <li>교복 신규 주문은 신입생 사이즈 측정 기간에만 들어가므로, 이후에는 교복 구입이 어려울 수 있어요. 추후 방문하실 때는 <b>구입하실 품목의 사이즈가 매장에 있는지 먼저 확인</b>하신 뒤 방문해주세요.</li>
      </ul>
      <ModalActions>
        <Button type="button" size="small" onClick={() => dialog.current?.close()}>확인</Button>
      </ModalActions>
    </ModalDialog>
  );
}
