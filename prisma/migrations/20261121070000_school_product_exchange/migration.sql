-- CreateTable
CREATE TABLE "SchoolProductExchange" (
    "schoolId" TEXT NOT NULL,
    "fromProductId" TEXT NOT NULL,
    "toProductId" TEXT NOT NULL,

    CONSTRAINT "SchoolProductExchange_pkey" PRIMARY KEY ("schoolId","fromProductId","toProductId")
);

-- AddForeignKey
ALTER TABLE "SchoolProductExchange" ADD CONSTRAINT "SchoolProductExchange_schoolId_fromProductId_fkey" FOREIGN KEY ("schoolId", "fromProductId") REFERENCES "SchoolProduct"("schoolId", "productId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolProductExchange" ADD CONSTRAINT "SchoolProductExchange_schoolId_toProductId_fkey" FOREIGN KEY ("schoolId", "toProductId") REFERENCES "SchoolProduct"("schoolId", "productId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN "exchangedFromProductId" TEXT;
