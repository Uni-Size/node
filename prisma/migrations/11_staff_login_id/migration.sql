-- 스태프 로그인을 이메일 대신 아이디로 한다. 기존 값은 '@' 앞부분만 남겨 같은 계정을 이어 쓴다(admin@unisize.local → admin).
ALTER TABLE "User" RENAME COLUMN "email" TO "loginId";
ALTER INDEX "User_email_key" RENAME TO "User_loginId_key";
UPDATE "User" SET "loginId" = split_part("loginId", '@', 1) WHERE "loginId" LIKE '%@%';
