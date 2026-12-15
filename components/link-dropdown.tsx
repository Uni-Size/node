"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// 버튼 아래에 떠 있는 링크 목록. 네이티브 popover(top layer)라 표의 overflow에 잘리지 않고, 바깥 클릭·Esc로 닫힌다.
// 호버하면 열리고 벗어나면 닫힌다. 클릭하면 바깥을 누를 때까지 열려 있다. 스크롤하면 위치가 어긋나니 닫는다.
// ponytail: 화면 오른쪽·아래 끝에 걸리면 넘친다. 끝 쪽 칸에서 쓰게 되면 그때 위치 뒤집기를 붙인다.
// 상자(버튼의 부모) 안 마지막 줄에 넣어 쓴다. 열면 목록이 상자 바로 아래에 같은 너비로 붙어, 상자가 아래로 늘어나는 것처럼 보인다.
export function LinkDropdown({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [open, setOpen] = useState(false);

  const show = () => {
    clearTimeout(timer.current);
    // 상자 테두리 1px를 겹쳐 붙인다
    const rect = button.current!.parentElement!.getBoundingClientRect();
    Object.assign(popover.current!.style, { top: `${rect.bottom - 1}px`, left: `${rect.left}px`, width: `${rect.width}px` });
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
        className="flex items-center justify-center gap-1 px-2 py-1 text-12 text-gray-500 hover:bg-gray-50 hover:text-gray-900">
        {label} <span className={`text-11 transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      <div ref={popover} popover="auto" onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={hideSoon}
        onToggle={(e) => { const isOpen = e.newState === "open"; setOpen(isOpen); if (!isOpen) pinned.current = false; }}
        className="inset-auto m-0 max-h-72 overflow-y-auto rounded-b-md border border-gray-200 bg-white divide-y divide-gray-100 shadow-md">
        {items.map((item) => (
          <Link key={item.href} href={item.href} className="block whitespace-nowrap px-2 py-1 text-13 text-gray-800 hover:bg-gray-50 hover:text-primary-600">{item.label}</Link>
        ))}
      </div>
    </>
  );
}
