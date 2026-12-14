"use client";

import type { ReactNode, Ref } from "react";

export function ModalDialog({ dialogRef, title, onClose, children }: {
  dialogRef: Ref<HTMLDialogElement>;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto w-[calc(100%-32px)] max-w-md overflow-hidden rounded-xl bg-white p-0 backdrop:bg-black/40"
    >
      <div className="max-h-[85dvh] overflow-x-hidden overflow-y-auto overscroll-y-contain [scrollbar-width:thin] [scrollbar-color:var(--color-gray-300)_transparent]">
        {children}
      </div>
    </dialog>
  );
}
