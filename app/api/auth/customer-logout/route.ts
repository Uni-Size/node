import { NextResponse } from "next/server";
import { deleteSession } from "@/lib/auth";

// 매장 태블릿처럼 여러 가족이 같이 쓰는 기기에서 다음 학부모가 새로 인증할 수 있게 한다.
export async function POST(request: Request) { await deleteSession("customer"); return NextResponse.redirect(new URL("/visit", request.url), 303); }
