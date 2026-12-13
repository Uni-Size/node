import { deleteSession } from "@/lib/auth";

// 매장 태블릿처럼 여러 가족이 같이 쓰는 기기에서 다음 학부모가 새로 인증할 수 있게 한다.
// 상대경로 Location: Caddy 뒤에서는 request.url 호스트가 0.0.0.0:3000이라 절대 URL을 만들면 안 된다.
export async function POST() { await deleteSession("customer"); return new Response(null, { status: 303, headers: { Location: "/visit" } }); }
