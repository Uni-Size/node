-- CreateTable
CREATE TABLE "PatternSize" (
    "patternId" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "heightMin" INTEGER NOT NULL,
    "heightMax" INTEGER NOT NULL,
    "weightMin" INTEGER,
    "weightMax" INTEGER,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "PatternSize_pkey" PRIMARY KEY ("patternId","size")
);

-- AddForeignKey
ALTER TABLE "PatternSize" ADD CONSTRAINT "PatternSize_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "Pattern"("id") ON DELETE CASCADE ON UPDATE CASCADE;

