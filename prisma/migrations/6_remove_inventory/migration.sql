-- 재고(보유 수량)·발주를 없애고, 주문 승인 = 예약, 수령 = 출고로만 본다.

-- '재고 배정' 상태였던 주문은 '승인 완료'로 합친다.
UPDATE "Order" SET "status" = 'APPROVED' WHERE "status" = 'ALLOCATED';

ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
CREATE TYPE "OrderStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PREPARING', 'READY', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');
ALTER TABLE "Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus" USING ("status"::text::"OrderStatus");
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
DROP TYPE "OrderStatus_old";

ALTER TABLE "OrderItem" DROP COLUMN "allocation";
DROP TYPE "AllocationStatus";

DROP TABLE "PurchaseOrderItem";
DROP TABLE "PurchaseOrder";
DROP TABLE "Inventory";
