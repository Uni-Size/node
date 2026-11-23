-- 필수 여부는 지원 수량(supportedQty > 0)으로 정해진다. 별도 체크박스 칸은 없앤다.
ALTER TABLE "SchoolProduct" DROP COLUMN "isRequired";
