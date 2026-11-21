-- AlterTable
ALTER TABLE "SchoolProduct" ADD COLUMN "supportedQty" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN "supportedQty" INTEGER NOT NULL DEFAULT 0;
