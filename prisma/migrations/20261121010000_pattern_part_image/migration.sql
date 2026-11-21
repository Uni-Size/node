-- CreateEnum
CREATE TYPE "GarmentPart" AS ENUM ('TOP', 'BOTTOM');

-- 기존 패턴은 상의로 넣는다. 하의 품목이 쓰던 패턴은 시드(seed.ts)나 어드민 패턴 관리에서 하의 패턴으로 바꾼다.
ALTER TABLE "Pattern" ADD COLUMN "part" "GarmentPart" NOT NULL DEFAULT 'TOP';
ALTER TABLE "Pattern" ALTER COLUMN "part" DROP DEFAULT;

ALTER TABLE "Pattern" ADD COLUMN "image" BYTEA,
ADD COLUMN "imageType" TEXT,
ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- DropIndex / CreateIndex: 같은 이름이라도 상의·하의는 다른 패턴
DROP INDEX "Pattern_name_gender_season_key";
CREATE UNIQUE INDEX "Pattern_name_gender_season_part_key" ON "Pattern"("name", "gender", "season", "part");
