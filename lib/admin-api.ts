import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getCurrentUser, requireStaff } from "./auth";
import { prisma } from "./prisma";

// 핸들러에서 던지면 그 상태 코드·메시지로 응답한다(예: 409 충돌).
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type PrismaMessages = Partial<Record<"P2002" | "P2003" | "P2025" | "P2034", string>>;
const statusByCode = { P2002: 409, P2003: 409, P2025: 404, P2034: 409 } as const;

// API 공통 처리: 로그인 확인 → 핸들러 실행 → 검증·DB 오류를 화면용 한글 메시지로 변환.
// P2002 = unique 위반, P2003 = 다른 데이터가 참조 중(FK RESTRICT), P2025 = 대상 없음, P2034 = 동시 트랜잭션 충돌.
function handler<P>(getUser: () => Promise<{ id: string } | null>, unauthorized: string, messages: PrismaMessages, fn: (request: Request, params: P, userId: string) => Promise<unknown>) {
  return async (request: Request, context: { params: Promise<P> }) => {
    const user = await getUser();
    if (!user) return NextResponse.json({ message: unauthorized }, { status: 401 });
    try {
      return NextResponse.json((await fn(request, await context.params, user.id)) ?? {});
    } catch (error) {
      if (error instanceof ApiError) return NextResponse.json({ message: error.message }, { status: error.status });
      if (error instanceof ZodError) return NextResponse.json({ message: error.issues[0]?.message ?? "입력값을 확인해주세요." }, { status: 400 });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code in statusByCode) {
        const code = error.code as keyof typeof statusByCode;
        return NextResponse.json({ message: messages[code] ?? (code === "P2025" ? "대상을 찾을 수 없습니다." : code === "P2034" ? "동시에 처리된 작업과 겹쳤습니다. 다시 시도해주세요." : "다른 데이터와 충돌합니다.") }, { status: statusByCode[code] });
      }
      throw error;
    }
  };
}

// 어드민 API: 스태프만
export const adminHandler = <P = object>(messages: PrismaMessages, fn: (request: Request, params: P, userId: string) => Promise<unknown>) =>
  handler(requireStaff, "권한이 없습니다.", messages, fn);
// 학부모 API: 학부모 휴대폰 인증을 마친 손님만(계정 id로 자기 학생인지는 핸들러에서 확인)
export const customerHandler = <P = object>(messages: PrismaMessages, fn: (request: Request, params: P, userId: string) => Promise<unknown>) =>
  handler(async () => { const u = await getCurrentUser("customer"); return u?.phone && u.consentedAt ? u : null; }, "학부모 휴대폰 인증을 다시 해주세요.", messages, fn);

export const readJson = (request: Request) => request.json().catch(() => null);

// multipart 폼: 텍스트 필드는 객체로, 파일은 이름별로 따로 돌려준다. 빈 파일 칸(size 0)은 없는 것으로 본다.
export async function readForm(request: Request) {
  const form = await request.formData().catch(() => new FormData());
  const fields: Record<string, string> = {};
  const files: Record<string, File> = {};
  for (const [key, value] of form) {
    if (typeof value === "string") fields[key] = value;
    else if (value.size > 0) files[key] = value;
  }
  return { fields, files };
}

export const audit = (userId: string, action: string, entityType: string, entityId: string, metadata?: Prisma.InputJsonObject) =>
  prisma.auditLog.create({ data: { userId, action, entityType, entityId, metadata } });
