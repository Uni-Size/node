"use client";

import { createContext, useContext, useId, type ReactNode, type RefObject } from "react";

const ModalContext = createContext<(() => void) | null>(null);
export const useModalClose = () => useContext(ModalContext);

const initialValues = new WeakMap<HTMLDialogElement, string>();

function formValues(dialog: HTMLDialogElement) {
  const fields = dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("form input, form select, form textarea");
  return JSON.stringify(Array.from(fields, (field) => {
    if (field instanceof HTMLInputElement) {
      if (field.type === "checkbox" || field.type === "radio") return field.checked;
      if (field.type === "file") return Array.from(field.files ?? [], ({ name, size, lastModified }) => [name, size, lastModified]);
    }
    if (field instanceof HTMLSelectElement) return Array.from(field.selectedOptions, ({ value }) => value);
    return field.value;
  }));
}

export function openModal(dialog: HTMLDialogElement | null) {
  if (!dialog || dialog.open) return;
  initialValues.set(dialog, formValues(dialog));
  dialog.showModal();
}

function canClose(dialog: HTMLDialogElement) {
  const initial = initialValues.get(dialog);
  return initial === undefined || initial === formValues(dialog) || window.confirm("저장하지 않은 변경사항이 있습니다. 변경사항을 버리고 닫을까요?");
}

export function requestModalClose(dialog: HTMLDialogElement | null) {
  if (dialog?.open && canClose(dialog)) dialog.close();
}

export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex gap-2 [&>*]:h-9 [&>*]:flex-1">{children}</div>;
}

export function ModalDialog({ dialogRef, title, onClose, children }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        if (!canClose(event.currentTarget)) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestModalClose(event.currentTarget);
      }}
      className="m-auto w-[calc(100%-32px)] max-w-2xl overflow-hidden rounded-xl bg-white p-0 text-left backdrop:bg-black/40"
    >
      <div className="max-h-[min(90dvh,calc(100dvh-2rem))] overflow-x-hidden overflow-y-auto overscroll-y-contain [scrollbar-width:thin] [scrollbar-color:var(--color-gray-300)_transparent]">
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <h2 id={titleId} className="text-16 font-semibold text-gray-900">{title}</h2>
          <ModalContext.Provider value={() => requestModalClose(dialogRef.current)}>{children}</ModalContext.Provider>
        </div>
      </div>
    </dialog>
  );
}
