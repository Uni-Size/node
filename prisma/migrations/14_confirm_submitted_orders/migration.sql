-- 이미 제출된 사이즈 주문을 결제와 준비를 시작할 수 있는 상태로 옮긴다.
UPDATE "Order"
SET "status" = 'APPROVED',
    "approvedAt" = COALESCE("approvedAt", CURRENT_TIMESTAMP),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "status" = 'PENDING_APPROVAL';
