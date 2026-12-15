"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// 버튼 아래에 떠 있는 링크 목록. 네이티브 popover(top layer)라 표의 overflow에 잘리지 않고, 바깥 클릭·Esc로 닫힌다.
// 호버하면 열리고 벗어나면 닫힌다. 클릭하면 바깥을 누를 때까지 열려 있다. 스크롤하면 위치가 어긋나니 닫는다.
// ponytail: 화면 오른쪽·아래 끝에 걸리면 넘친다. 끝 쪽 칸에서 쓰게 되면 그때 위치 뒤집기를 붙인다.
// buttonClassName: 버튼 모양을 바꿀 때(예: 다른 상자 안의 한 줄로 넣을 때)
export function LinkDropdown({ label, items, buttonClassName = "inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-gray-200 bg-white px-2 py-0.5 text-13 text-gray-700 hover:bg-gray-100" }: { label: string; items: { href: string; label: string }[]; buttonClassName?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [open, setOpen] = useState(false);

  const show = () => {
    clearTimeout(timer.current);
    const rect = button.current!.getBoundingClientRect();
    Object.assign(popover.current!.style, { top: `${rect.bottom + 4}px`, left: `${rect.left}px` });
    if (!popover.current!.matches(":popover-open")) popover.current!.showPopover();
  };
  const hideSoon = () => {
    if (!pinned.current) timer.current = setTimeout(() => popover.current?.hidePopover(), 150);
  };

  useEffect(() => {
    if (!open) return;
    const close = () => popover.current?.hidePopover();
    window.addEventListener("scroll", close, { capture: true, once: true });
    return () => window.removeEventListener("scroll", close, { capture: true });
  }, [open]);

  return (
    <>
      <button ref={button} type="button" aria-expanded={open} onMouseEnter={show} onMouseLeave={hideSoon}
        onClick={() => { pinned.current = true; show(); }}
        className={buttonClassName}>
        {label} <span className={`text-11 transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      <div ref={popover} popover="auto" onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={hideSoon}
        onToggle={(e) => { const isOpen = e.newState === "open"; setOpen(isOpen); if (!isOpen) pinned.current = false; }}
        className="inset-auto m-0 min-w-40 max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg">
        {items.map((item) => (
          <Link key={item.href} href={item.href} className="block whitespace-nowrap rounded-md px-3 py-2 text-14 text-gray-800 hover:bg-gray-100">{item.label}</Link>
        ))}
      </div>
    </>
  );
}
