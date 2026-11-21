-- AlterTable
ALTER TABLE "Order" ADD COLUMN "deliveryAddress" TEXT,
ADD COLUMN "shippingFee" INTEGER NOT NULL DEFAULT 0;
