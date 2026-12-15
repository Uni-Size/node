"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// 버튼 아래에 떠 있는 링크 목록. 네이티브 popover(top layer)라 표의 overflow에 잘리지 않는다.
// 클릭으로만 연다(호버로 열면 목록이 버튼 자리를 덮어, 이어진 클릭이 첫 링크에 떨어진다).
// 상자(버튼의 부모) 안 마지막 줄에 넣어 쓴다. 열면 버튼 줄 자리부터 같은 너비의 목록이 덮어 내려가, 상자가 아래로 늘어나는 것처럼 보인다.
// 버튼은 펼친 목록의 맨 아래 줄로 옮겨 가고(누르면 접힘), 표의 줄 높이는 그대로다.
// 한 번에 한 목록만 열린다. 단 group이 같은 드롭다운(예: 패턴 한 줄의 사용 품목·사용 학교)은 함께 열리고 함께 닫힌다.
// popover="auto"는 하나를 열면 나머지를 닫아 둘을 동시에 못 여니, manual로 두고 열림·바깥 클릭·Esc·스크롤 닫기를 여기서 맡는다.
// ponytail: 화면 오른쪽·아래 끝에 걸리면 넘친다. 끝 쪽 칸에서 쓰게 되면 그때 위치 뒤집기를 붙인다.

type Entry = { group?: string; show: () => void; hide: () => void; owns: (node: Node) => boolean };
const all = new Set<Entry>();
const opened = new Set<Entry>();

const closeAll = () => [...opened].forEach((e) => e.hide());
const onPointerDown = (e: PointerEvent) => {
  if (![...opened].some((entry) => entry.owns(e.target as Node))) closeAll();
};
const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") closeAll(); };
// 열린 동안만 문서 이벤트를 듣는다
function track() {
  if (opened.size > 0) {
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", closeAll, true);
  } else {
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("scroll", closeAll, true);
  }
}

export function LinkDropdown({ label, items, group }: { label: string; items: { href: string; label: string }[]; group?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const entry = useRef<Entry>(null);

  useEffect(() => {
    const self: Entry = {
      group,
      show() {
        // 너비·왼쪽은 상자에, 위는 버튼 줄의 구분선(1px)에 맞춘다
        const box = button.current!.parentElement!.getBoundingClientRect();
        const top = button.current!.getBoundingClientRect().top - 1;
        Object.assign(popover.current!.style, { top: `${top}px`, left: `${box.left}px`, width: `${box.width}px` });
        if (!popover.current!.matches(":popover-open")) popover.current!.showPopover();
        opened.add(self); setOpen(true); track();
      },
      hide() {
        if (popover.current?.matches(":popover-open")) popover.current.hidePopover();
        opened.delete(self); setOpen(false); track();
      },
      owns: (node) => !!(button.current?.contains(node) || popover.current?.contains(node)),
    };
    entry.current = self;
    all.add(self);
    return () => { self.hide(); all.delete(self); };
  }, [group]);

  // 같은 그룹 밖의 열린 목록은 닫고, 그룹 전체(그룹이 없으면 자기만)를 연다
  const openGroup = () => {
    const self = entry.current!;
    opened.forEach((e) => { if (!group || e.group !== group) e.hide(); });
    (group ? [...all].filter((e) => e.group === group) : [self]).forEach((e) => e.show());
  };
  const closeGroup = () => (group ? [...opened].filter((e) => e.group === group) : [entry.current!]).forEach((e) => e.hide());

  return (
    <>
      <button ref={button} type="button" aria-expanded={open} onClick={openGroup}
        className="flex items-center justify-center gap-1 px-2 py-1 text-12 text-gray-500 hover:bg-gray-50 hover:text-gray-900">
        {label} <span className="text-11">▾</span>
      </button>
      <div ref={popover} popover="manual"
        className="inset-auto m-0 rounded-b-md border border-gray-200 border-t-gray-100 bg-white shadow-md">
        <div className="max-h-64 overflow-y-auto divide-y divide-gray-100">
          {items.map((item) => (
            <Link key={item.href} href={item.href} className="block whitespace-nowrap px-2 py-1 text-13 text-gray-800 hover:bg-gray-50 hover:text-primary-600">{item.label}</Link>
          ))}
        </div>
        <button type="button" onClick={closeGroup}
          className="flex w-full items-center justify-center gap-1 border-t border-gray-100 px-2 py-1 text-12 text-gray-500 hover:bg-gray-50 hover:text-gray-900">
          {label} <span className="text-11">▴</span>
        </button>
      </div>
    </>
  );
}
