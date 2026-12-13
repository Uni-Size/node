import { NextResponse, type NextRequest } from "next/server";

// 직원 로그인 쿠키가 아예 없으면 어드민 화면을 그리기 전에(DB 조회 없이) 로그인 화면으로 보낸다.
// 쿠키가 있으면 세션이 유효한지는 각 화면(staffPage)·API(requireStaff)가 확인한다.
// 쿠키 이름은 lib/auth.ts COOKIE_NAME.staff와 같아야 한다.
export function middleware(request: NextRequest) {
  if (request.cookies.has("unisize_staff_session")) return NextResponse.next();
  if (request.nextUrl.pathname.endsWith("/export")) return NextResponse.json({ message: "권한이 없습니다." }, { status: 401 });
  return NextResponse.redirect(new URL("/staff-login", request.url));
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
