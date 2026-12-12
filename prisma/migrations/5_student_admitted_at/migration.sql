-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "admittedAt" TIMESTAMP(3);


-- 기존 학생은 이미 입장·주문 단계를 지났으므로 등록 시각으로 승인 처리한다
UPDATE "Student" SET "admittedAt" = "createdAt";
