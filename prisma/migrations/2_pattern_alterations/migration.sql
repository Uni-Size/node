-- CreateTable
CREATE TABLE "AlterationType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "AlterationType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatternAlteration" (
    "patternId" TEXT NOT NULL,
    "alterationTypeId" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL,

    CONSTRAINT "PatternAlteration_pkey" PRIMARY KEY ("patternId","alterationTypeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "AlterationType_name_key" ON "AlterationType"("name");

-- AddForeignKey
ALTER TABLE "PatternAlteration" ADD CONSTRAINT "PatternAlteration_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "Pattern"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatternAlteration" ADD CONSTRAINT "PatternAlteration_alterationTypeId_fkey" FOREIGN KEY ("alterationTypeId") REFERENCES "AlterationType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

