import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin-login-form";
import { Brand } from "@/components/brand";
import { requireStaff, safeNext } from "@/lib/auth";

// 로컬 개발과 develop 배포(EC2, ADMIN_LOGIN_PREFILL=true)에서만 관리자 계정을 미리 채운다.
// 운영(ECS)에서는 페이지 소스에 비밀번호가 노출되므로 채우지 않는다.
const devDefaults = process.env.NODE_ENV === "production" && process.env.ADMIN_LOGIN_PREFILL !== "true" ? undefined : {
  loginId: (process.env.ADMIN_EMAIL ?? "admin").split("@")[0],
  password: process.env.ADMIN_PASSWORD ?? "change-this-before-production",
};

export default async function StaffLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await requireStaff()) redirect(next);
  return <main className="min-h-screen grid place-items-center bg-gray-050 px-5"><section className="w-full max-w-100 rounded-xl border border-gray-200 bg-white p-8 shadow-sm"><Brand/><h1 className="mt-8 text-24 font-bold">매장 관리 로그인</h1><p className="mt-2 text-14 text-gray-500">승인된 관리자 및 스태프 계정으로 로그인하세요.</p><AdminLoginForm defaults={devDefaults} next={next}/></section></main>;
}
