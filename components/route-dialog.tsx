"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ModalDialog } from "@/components/ui/ModalDialog";

// URL(?edit= 등)로 여는 모달. 열린 채로 그려지고, 닫히면 closeHref로 돌아간다.
export function RouteDialog({ title, closeHref, children }: {
  title: string;
  closeHref: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <ModalDialog dialogRef={dialog} title={title} onClose={() => router.replace(closeHref, { scroll: false })}>
      {children}
    </ModalDialog>
  );
}
