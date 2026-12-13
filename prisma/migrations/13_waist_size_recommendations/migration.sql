BEGIN;

ALTER TABLE "Student" ADD COLUMN "waistCm" DOUBLE PRECISION;
ALTER TABLE "Pattern" ADD COLUMN "waistSizeChart" TEXT NOT NULL DEFAULT '';

UPDATE "Pattern"
SET "waistSizeChart" = $chart$62-63.5 62
63.5-66.5 65
66.5-69.5 68
69.5-72.5 71
72.5-75.5 74
75.5-78.5 77
78.5-81.5 80
81.5-84.5 83
84.5-87.5 86
87.5-90.5 89
90.5-93.5 92
93.5-96.5 95
96.5-99.5 98
99.5-101 101$chart$
WHERE "part" = 'BOTTOM' AND ("name" LIKE '%치마' OR "name" = '반고무줄바지');

UPDATE "Pattern"
SET "waistSizeChart" = $chart$62-66.5 85 90
66.5-72.5 95
72.5-78.5 95 100
78.5-84.5 105
84.5-90.5 110
90.5-96.5 115
96.5-101 120$chart$
WHERE "name" IN ('셔츠', '조끼', '자켓', '재킷', '체육복 상의', '체육복 하의');

COMMIT;
