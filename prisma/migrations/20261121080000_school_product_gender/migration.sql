-- 학교 판매 품목마다 주문 화면에 보일 학생 성별(남/여/공용). 기존 행은 품목 패턴의 성별로 채운다.
ALTER TABLE "SchoolProduct" ADD COLUMN "gender" "PatternGender" NOT NULL DEFAULT 'UNISEX';
UPDATE "SchoolProduct" sp SET "gender" = pt."gender" FROM "Product" p JOIN "Pattern" pt ON pt."id" = p."patternId" WHERE p."id" = sp."productId";
