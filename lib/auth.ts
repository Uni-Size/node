import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "./prisma";

// 직원과 학생은 쿠키를 따로 쓴다. 한 브라우저(매장 태블릿 등)에서 학생 등록을 해도 직원 로그인이 덮어써지지 않는다.
export type SessionKind = "staff" | "customer";
const COOKIE_NAME: Record<SessionKind, string> = { staff: "unisize_staff_session", customer: "unisize_session" };
const SESSION_DAYS = 7;

export function verifyPassword(password: string, stored: string | null) {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string, kind: SessionKind) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({ data: { userId, tokenHash: tokenHash(token), expiresAt } });
  const store = await cookies();
  store.set(COOKIE_NAME[kind], token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt });
}

// 한 요청 안에서는 한 번만 조회한다(레이아웃·page·logStaffView가 각각 불러도 세션 쿼리 1번). 라우트 핸들러에선 캐시 없이 매번 조회.
export const getCurrentUser = cache(async (kind: SessionKind) => {
  const token = (await cookies()).get(COOKIE_NAME[kind])?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({ where: { tokenHash: tokenHash(token) }, include: { user: true } });
  if (!session || session.expiresAt <= new Date()) return null;
  return session.user;
});

export async function deleteSession(kind: SessionKind) {
  const store = await cookies();
  const token = store.get(COOKIE_NAME[kind])?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
  store.delete(COOKIE_NAME[kind]);
}

export async function requireStaff() {
  const user = await getCurrentUser("staff");
  return user && (user.role === "ADMIN" || user.role === "STAFF") ? user : null;
}

// 어드민 화면(page)의 첫 줄에서 부른다. 레이아웃의 redirect만으로는 page가 같이 렌더링돼
// 로그인하지 않은 요청에도 화면 내용(학생 정보 포함)이 응답에 실려 나간다(Next.js는 layout과 page를 병렬로 그린다).
export async function staffPage() {
  const user = await requireStaff();
  if (!user) redirect("/staff-login");
  return user;
}

// 로그인 후 돌아갈 경로: 어드민 화면만 받는다. 외부 주소(https://…, //…)로 보내는 오픈 리다이렉트를 막는다.
export const safeNext = (next: unknown) => (typeof next === "string" && /^\/admin(?:[/?]|$)/.test(next) ? next : "/admin");

// 최고 관리자만: 학생 개인정보를 통째로 내려받는 기능 등
export async function requireAdmin() {
  const user = await getCurrentUser("staff");
  return user?.role === "ADMIN" ? user : null;
}

// ── 학부모 휴대폰 SMS 인증 ──
export const PHONE_RE = /^01[016789]\d{7,8}$/;
export const normalizePhone = (raw: unknown) => String(raw ?? "").replace(/\D/g, "");
export const CODE_TTL_MS = 3 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
// 로컬 개발에서는 학부모 휴대폰 인증번호 단계를 건너뛴다(번호·동의만 받고 바로 로그인). 배포 이미지는 NODE_ENV=production.
export const PHONE_VERIFY_SKIP = process.env.NODE_ENV !== "production";
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
// 번호를 섞어 해시 → 같은 코드라도 번호마다 해시가 다르다.
// ponytail: 6자리라 DB가 유출되면 해시를 역산할 수 있다. 3분 뒤 만료·확인 즉시 삭제로 버틴다. 더 막으려면 서버 비밀값으로 HMAC.
export const codeHash = (phone: string, code: string) => createHash("sha256").update(`${phone}:${code}`).digest("hex");
export function sameHash(a: string, b: string) {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}
