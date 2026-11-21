-- CreateEnum
CREATE TYPE "PatternGender" AS ENUM ('MALE', 'FEMALE', 'UNISEX');

-- CreateEnum
CREATE TYPE "Season" AS ENUM ('WINTER', 'SUMMER');

-- CreateTable
CREATE TABLE "Pattern" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gender" "PatternGender" NOT NULL,
    "season" "Season" NOT NULL,

    CONSTRAINT "Pattern_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Pattern_name_gender_season_key" ON "Pattern"("name", "gender", "season");

-- 기존 Product.basePattern 문자열을 Pattern 행으로 옮긴다.
-- 성별·계절 정보는 원래 없었으므로 공용·동복으로 넣는다. 다르면 어드민 패턴 관리에서 고친다.
INSERT INTO "Pattern" ("id", "name", "gender", "season")
SELECT 'pat_' || md5("basePattern"), "basePattern", 'UNISEX', 'WINTER'
FROM (SELECT DISTINCT "basePattern" FROM "Product") AS existing;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "patternId" TEXT;
UPDATE "Product" SET "patternId" = 'pat_' || md5("basePattern");
ALTER TABLE "Product" ALTER COLUMN "patternId" SET NOT NULL;
ALTER TABLE "Product" DROP COLUMN "basePattern";

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "Pattern"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
