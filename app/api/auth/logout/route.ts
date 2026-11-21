import { NextResponse } from "next/server";
import { deleteSession } from "@/lib/auth";
export async function POST(request: Request) { await deleteSession("staff"); return NextResponse.redirect(new URL("/staff-login", request.url), 303); }
