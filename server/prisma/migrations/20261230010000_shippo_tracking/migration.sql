ALTER TABLE "orders"
  ADD COLUMN "shippo_id" TEXT,
  ADD COLUMN "shippo_state" TEXT,
  ADD COLUMN "shippo_next_check" TIMESTAMP(3);

CREATE UNIQUE INDEX "orders_shippo_id_key" ON "orders"("shippo_id");
CREATE INDEX "orders_shippo_next_check_idx" ON "orders"("shippo_next_check");
