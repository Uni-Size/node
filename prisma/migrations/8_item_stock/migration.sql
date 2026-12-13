-- 품목 재고 확인 상태(확인 전 / 재고 있음 / 예약). 이미 준비했거나 받아간 품목은 매장에 있었던 것으로 본다.
CREATE TYPE "StockState" AS ENUM ('UNCHECKED', 'IN_STOCK', 'RESERVED');
ALTER TABLE "OrderItem" ADD COLUMN "stock" "StockState" NOT NULL DEFAULT 'UNCHECKED';
UPDATE "OrderItem" SET "stock" = 'IN_STOCK' WHERE "preparedQty" > 0 OR "receivedQty" > 0;
