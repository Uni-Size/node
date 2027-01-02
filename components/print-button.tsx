"use client";
import { useEffect } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";

// 가로로 눕힌 라벨 150×100mm에서 여백(아래 5mm, 나머지 3mm)을 뺀 인쇄 영역(app/admin/orders/[id]의 @page와 같은 값). 96px = 25.4mm
const WIDTH = "144mm";
const MAX_HEIGHT = (92 / 25.4) * 96 * 0.98; // 화면과 인쇄의 반올림 차이만큼 2% 남긴다

// 인쇄 직전에 [data-slip]을 종이 모양(paper: 스타일)으로 바꿔 높이를 재고, 한 장에 들어갈 때까지 줄인다.
// 버튼이 아니라 beforeprint에 걸어 ⌘P로 인쇄해도 똑같이 맞춘다.
function fitToLabel() {
  const slip = document.querySelector<HTMLElement>("[data-slip]");
  if (!slip) return;
  slip.dataset.paper = "";
  let zoom = 0.9;
  const overflows = () => {
    slip.style.setProperty("--slip-zoom", zoom.toFixed(2));
    slip.style.width = `calc(${WIDTH} / ${zoom.toFixed(2)})`; // zoom은 폭도 줄이므로 되돌려 종이 폭에 맞춘다
    return slip.getBoundingClientRect().height > MAX_HEIGHT;
  };
  while (overflows() && zoom > 0.1) zoom -= 0.01;
  slip.style.width = "";
  delete slip.dataset.paper;
}

// 브라우저 인쇄 창을 연다. 프린터·매수는 그 창에서 고른다.
export function PrintButton({ label }: { label: string }) {
  useEffect(() => {
    window.addEventListener("beforeprint", fitToLabel);
    return () => window.removeEventListener("beforeprint", fitToLabel);
  }, []);
  return <Button type="button" variant="outline" size="small" onClick={() => window.print()}><Printer className="w-4 h-4" />{label}</Button>;
}
