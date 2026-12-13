-- 결제를 품목별 개수(paidQty)에서 주문 단위 장부(Payment: 결제 +, 환불 −)로 옮긴다.
ALTER TABLE "Payment" ADD COLUMN "note" TEXT, ADD COLUMN "userId" TEXT;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Payment_orderId_idx" ON "Payment"("orderId");

-- 지금까지 기록한 결제(품목별 결제 개수 × 단가)를 주문마다 한 줄로 옮긴다
INSERT INTO "Payment" ("id", "orderId", "amount", "method", "note", "paidAt")
SELECT 'mig' || md5(i."orderId"), i."orderId", SUM(i."paidQty" * i."unitPrice"), '현장', '기존 결제 기록', MAX(o."updatedAt")
FROM "OrderItem" i JOIN "Order" o ON o."id" = i."orderId"
WHERE i."paidQty" > 0
GROUP BY i."orderId";

ALTER TABLE "OrderItem" DROP COLUMN "paidQty";
