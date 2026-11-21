-- 데이터 보정(1회): 시드 샘플 주문 UN-20261104-001은 품목이 ALLOCATED로 만들어졌지만 재고 예약(reserved)이 잡히지 않았다.
-- 이미 그 주문이 들어 있는 DB에서 남은 수량만큼 예약을 채운다. 새 DB에서는 이 시점에 주문이 없어 아무 일도 하지 않고,
-- 시드(seed.ts)가 주문을 만들 때 예약을 함께 잡는다.
-- 수령·취소된 주문은 제외하고, 보유가 모자라면(가용 < 필요) 그 사이즈는 건드리지 않는다(CHECK 제약 위반 방지).
UPDATE "Inventory" AS inv
SET "reserved" = inv."reserved" + (i."quantity" - i."receivedQty"),
    "version" = inv."version" + 1,
    "updatedAt" = NOW()
FROM "OrderItem" AS i
JOIN "Order" AS o ON o."id" = i."orderId"
WHERE o."orderNumber" = 'UN-20261104-001'
  AND o."status" NOT IN ('RECEIVED', 'CANCELLED')
  AND i."allocation" = 'ALLOCATED'
  AND i."receivedQty" < i."quantity"
  AND i."skuId" = inv."skuId"
  AND inv."onHand" - inv."reserved" >= i."quantity" - i."receivedQty";
