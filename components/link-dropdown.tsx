"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// 버튼 아래에 떠 있는 링크 목록. 네이티브 popover(top layer)라 표의 overflow에 잘리지 않고, 바깥 클릭·Esc로 닫힌다.
// 클릭으로만 연다(호버로 열면 목록이 버튼 자리를 덮어, 이어진 클릭이 첫 학교 링크에 떨어진다). 스크롤하면 위치가 어긋나니 닫는다.
// ponytail: 화면 오른쪽·아래 끝에 걸리면 넘친다. 끝 쪽 칸에서 쓰게 되면 그때 위치 뒤집기를 붙인다.
// 상자(버튼의 부모) 안 마지막 줄에 넣어 쓴다. 열면 버튼 줄 자리부터 같은 너비의 목록이 덮어 내려가, 상자가 아래로 늘어나는 것처럼 보인다.
// 버튼은 펼친 목록의 맨 아래 줄로 옮겨 가고(누르면 접힘), 표의 줄 높이는 그대로다.
export function LinkDropdown({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const show = () => {
    // 너비·왼쪽은 상자에, 위는 버튼 줄의 구분선(1px)에 맞춘다
    const box = button.current!.parentElement!.getBoundingClientRect();
    const top = button.current!.getBoundingClientRect().top - 1;
    Object.assign(popover.current!.style, { top: `${top}px`, left: `${box.left}px`, width: `${box.width}px` });
    if (!popover.current!.matches(":popover-open")) popover.current!.showPopover();
  };

  useEffect(() => {
    if (!open) return;
    const close = () => popover.current?.hidePopover();
    window.addEventListener("scroll", close, { capture: true, once: true });
    return () => window.removeEventListener("scroll", close, { capture: true });
  }, [open]);

  return (
    <>
      <button ref={button} type="button" aria-expanded={open} onClick={show}
        className="flex items-center justify-center gap-1 px-2 py-1 text-12 text-gray-500 hover:bg-gray-50 hover:text-gray-900">
        {label} <span className="text-11">▾</span>
      </button>
      <div ref={popover} popover="auto" onToggle={(e) => setOpen(e.newState === "open")}
        className="inset-auto m-0 rounded-b-md border border-gray-200 border-t-gray-100 bg-white shadow-md">
        <div className="max-h-64 overflow-y-auto divide-y divide-gray-100">
          {items.map((item) => (
            <Link key={item.href} href={item.href} className="block whitespace-nowrap px-2 py-1 text-13 text-gray-800 hover:bg-gray-50 hover:text-primary-600">{item.label}</Link>
          ))}
        </div>
        <button type="button" onClick={() => popover.current?.hidePopover()}
          className="flex w-full items-center justify-center gap-1 border-t border-gray-100 px-2 py-1 text-12 text-gray-500 hover:bg-gray-50 hover:text-gray-900">
          {label} <span className="text-11">▴</span>
        </button>
      </div>
    </>
  );
}
