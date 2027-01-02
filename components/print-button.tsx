"use client";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";

// 브라우저 인쇄 창을 연다. 프린터·매수는 그 창에서 고른다.
export function PrintButton({ label }: { label: string }) {
  return <Button type="button" variant="outline" size="small" onClick={() => window.print()}><Printer className="w-4 h-4" />{label}</Button>;
}
