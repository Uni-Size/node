-- 학부모 휴대폰 SMS 인증
CREATE TABLE "PhoneVerification" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PhoneVerification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PhoneVerification_phone_createdAt_idx" ON "PhoneVerification"("phone", "createdAt");

-- 기존 데이터: 학생마다 따로 있던 손님 계정을 보호자 번호 하나당 계정 하나로 합친다.
-- 1) 번호마다 가장 먼저 등록된 학생의 계정에 그 번호를 붙인다(이미 그 번호를 쓰는 계정이 있으면 건너뜀).
WITH first AS (
  SELECT DISTINCT ON ("guardianPhone") "guardianPhone", "userId"
  FROM "Student" WHERE "userId" IS NOT NULL
  ORDER BY "guardianPhone", "createdAt"
)
UPDATE "User" u SET "phone" = f."guardianPhone", "name" = '보호자'
FROM first f
WHERE u."id" = f."userId" AND u."role" = 'CUSTOMER'
  AND NOT EXISTS (SELECT 1 FROM "User" x WHERE x."phone" = f."guardianPhone");
-- 2) 같은 보호자 번호의 학생을 모두 그 계정으로 옮긴다.
UPDATE "Student" s SET "userId" = u."id"
FROM "User" u
WHERE u."phone" = s."guardianPhone" AND u."role" = 'CUSTOMER';
-- 3) 손님 로그인은 모두 끊는다. 합친 계정은 형제 학생까지 보이므로, 예전 로그인이 남은 기기(매장 태블릿 등)에서
--    다른 가족 정보가 보이지 않게 SMS로 다시 인증받게 한다. 옛 계정 행은 감사 기록 때문에 남김.
DELETE FROM "Session" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "role" = 'CUSTOMER');
