-- 가용(보유 − 예약)이 음수가 되지 않도록 DB에서 막는다. 앱 코드(재고 수정·배정)도 먼저 검사하지만, 이 제약이 마지막 안전장치다.
-- Prisma 스키마는 CHECK 제약을 표현하지 못하므로 SQL로만 관리한다(prisma migrate diff에는 나타나지 않음).
ALTER TABLE "Inventory" ADD CONSTRAINT "Inventory_stock_non_negative" CHECK ("reserved" >= 0 AND "onHand" >= "reserved");
