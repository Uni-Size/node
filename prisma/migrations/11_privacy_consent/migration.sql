-- 학부모(법정대리인) 개인정보 수집·이용 동의 시각. 비어 있으면 아직 동의 전.
ALTER TABLE "User" ADD COLUMN "consentedAt" TIMESTAMP(3);
