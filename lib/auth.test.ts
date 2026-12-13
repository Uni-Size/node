import { describe, expect, it } from "vitest";
import { PHONE_RE, codeHash, newCode, normalizePhone, sameHash } from "./auth";

describe("학부모 휴대폰 인증 헬퍼", () => {
  it("번호는 숫자만 남기고 휴대폰 형식만 받는다", () => {
    expect(normalizePhone("010-1234-5678")).toBe("01012345678");
    expect(PHONE_RE.test("01012345678")).toBe(true);
    expect(PHONE_RE.test("0212345678")).toBe(false);
  });
  it("인증번호는 항상 6자리 숫자", () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^\d{6}$/);
  });
  it("같은 번호·코드만 맞고, 번호가 다르면 같은 코드도 틀린다", () => {
    const h = codeHash("01012345678", "123456");
    expect(sameHash(h, codeHash("01012345678", "123456"))).toBe(true);
    expect(sameHash(h, codeHash("01012345678", "123457"))).toBe(false);
    expect(sameHash(h, codeHash("01099998888", "123456"))).toBe(false);
  });
});
