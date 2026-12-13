import { expect, test } from "vitest";
import { consentConfirmText } from "./privacy";

// SMS는 90바이트(EUC-KR: 한글·기호 2바이트, ASCII 1바이트)까지. 넘으면 LMS 요금으로 나간다.
test("동의 확인 문자는 SMS 한도(90바이트) 안", () => {
  const bytes = [...consentConfirmText].reduce((n, c) => n + (c.charCodeAt(0) < 128 ? 1 : 2), 0);
  expect(bytes).toBeLessThanOrEqual(90);
});
