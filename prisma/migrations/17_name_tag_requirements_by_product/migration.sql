ALTER TABLE "School" RENAME COLUMN "nameTagRequired" TO "nameTagsEnabled";

-- Keep enabled schools already configured for group purchases or attachment.
UPDATE "School" AS school
SET "nameTagsEnabled" = true
WHERE school."nameTagBundleSize" > 0 OR EXISTS (
  SELECT 1 FROM "SchoolProduct" AS product
  WHERE product."schoolId" = school.id AND product."nameTagAttachable"
);

ALTER TABLE "SchoolProduct" ADD COLUMN "nameTagRequired" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrderItem" ADD COLUMN "nameTagRequired" BOOLEAN NOT NULL DEFAULT false;
