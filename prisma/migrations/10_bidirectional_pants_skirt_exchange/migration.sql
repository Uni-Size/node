INSERT INTO "SchoolProductExchange" ("schoolId", "fromProductId", "toProductId")
SELECT exchange."schoolId", exchange."toProductId", exchange."fromProductId"
FROM "SchoolProductExchange" AS exchange
JOIN "Product" AS source ON source.id = exchange."fromProductId"
JOIN "Product" AS target ON target.id = exchange."toProductId"
WHERE (source."itemType" = '바지' AND target."itemType" = '치마')
   OR (source."itemType" = '치마' AND target."itemType" = '바지')
ON CONFLICT ("schoolId", "fromProductId", "toProductId") DO NOTHING;
