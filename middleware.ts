import { NextResponse, type NextRequest } from "next/server";

// 직원 로그인 쿠키가 아예 없으면 어드민 화면을 그리기 전에(DB 조회 없이) 로그인 화면으로 보낸다.
// 쿠키가 있으면 세션이 유효한지는 각 화면(staffPage)·API(requireStaff)가 확인한다.
// 쿠키 이름은 lib/auth.ts COOKIE_NAME.staff와 같아야 한다.
export function middleware(request: NextRequest) {
  if (request.cookies.has("unisize_staff_session")) return NextResponse.next();
  if (request.nextUrl.pathname.endsWith("/export")) return NextResponse.json({ message: "권한이 없습니다." }, { status: 401 });
  // 로그인 후 보던 화면으로 돌아오도록 경로를 넘긴다(staff-login이 /admin 경로만 받는다)
  const login = new URL("/staff-login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = { matcher: ["/admin", "/admin/:path*"] };
