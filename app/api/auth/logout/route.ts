import { deleteSession } from "@/lib/auth";
// 상대경로 Location: Caddy 뒤에서는 request.url 호스트가 0.0.0.0:3000이라 절대 URL을 만들면 안 된다.
export async function POST() { await deleteSession("staff"); return new Response(null, { status: 303, headers: { Location: "/staff-login" } }); }
