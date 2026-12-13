import { describe, expect, it } from "vitest";
import { PHONE_RE, codeHash, newCode, normalizePhone, safeNext, sameHash } from "./auth";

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

describe("로그인 후 돌아갈 경로", () => {
  it("어드민 경로만 그대로, 나머지는 /admin", () => {
    expect(safeNext("/admin")).toBe("/admin");
    expect(safeNext("/admin/orders/123?tab=pay")).toBe("/admin/orders/123?tab=pay");
    expect(safeNext("/admin?school=1")).toBe("/admin?school=1");
    for (const bad of ["https://evil.com", "//evil.com", "/adminx", "/order/1", "", undefined, ["/admin"]])
      expect(safeNext(bad)).toBe("/admin");
  });
});
