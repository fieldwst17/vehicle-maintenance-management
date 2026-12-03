-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('OPENING', 'IN', 'OUT', 'RETURN', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "partId" UUID NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "balanceAfter" DECIMAL(12,2) NOT NULL,
    "unitCost" DECIMAL(12,2),
    "reference" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workOrderId" UUID,
    "createdById" UUID,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_movements_partId_createdAt_idx" ON "stock_movements"("partId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "stock_movements_workOrderId_idx" ON "stock_movements"("workOrderId");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_partId_fkey" FOREIGN KEY ("partId") REFERENCES "parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: start the ledger from the current balances, so the sum of movements per part equals parts."stockQuantity"
INSERT INTO "stock_movements" ("id", "partId", "type", "quantity", "balanceAfter", "unitCost", "note", "createdAt")
SELECT gen_random_uuid(), "id", 'OPENING', "stockQuantity", "stockQuantity", "unitCost", 'ยอดยกมา (เริ่มบันทึกความเคลื่อนไหว)', now()
FROM "parts"
WHERE "stockQuantity" <> 0;
