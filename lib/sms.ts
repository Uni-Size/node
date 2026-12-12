import { createHmac, randomBytes } from "node:crypto";

// 문자 발송(Solapi). 업체를 바꾸면 이 파일만 고친다.
// 키가 없으면 개발 환경에서는 보내지 않고 서버 로그에 찍는다(운영에서는 오류).
export async function sendSms(to: string, text: string) {
  const { SOLAPI_API_KEY: key, SOLAPI_API_SECRET: secret, SMS_SENDER: from } = process.env;
  if (!key || !secret || !from) {
    if (process.env.NODE_ENV === "production") throw new Error("SMS 발송 설정(SOLAPI_API_KEY, SOLAPI_API_SECRET, SMS_SENDER)이 없습니다.");
    console.log(`[sms:dev] ${to} ← ${text}`);
    return;
  }
  const date = new Date().toISOString();
  const salt = randomBytes(16).toString("hex");
  const signature = createHmac("sha256", secret).update(date + salt).digest("hex");
  // 공식 SDK(solapi 6.x)의 send()와 같은 주소·형식. 서명 = HMAC-SHA256(시크릿, date + salt)
  const res = await fetch("https://api.solapi.com/messages/v4/send-many/fast", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `HMAC-SHA256 apiKey=${key}, date=${date}, salt=${salt}, signature=${signature}` },
    body: JSON.stringify({ messages: [{ to, from, text }] }),
  });
  if (!res.ok) throw new Error(`SMS 발송 실패 (${res.status}): ${await res.text()}`);
  // 발신번호 미등록·잔액 부족 같은 실패는 HTTP 200에 failedMessageList로 온다
  const failed = ((await res.json()) as { failedMessageList?: { statusCode: string; statusMessage: string }[] }).failedMessageList ?? [];
  if (failed.length > 0) throw new Error(`SMS 접수 실패 (${failed[0].statusCode}): ${failed[0].statusMessage}`);
}
