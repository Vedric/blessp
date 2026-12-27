ALTER TABLE "orders" ADD COLUMN "carrier" TEXT, ADD COLUMN "tracking_number" TEXT,
ADD CONSTRAINT "orders_tracking_pair" CHECK (("carrier" IS NULL) = ("tracking_number" IS NULL));

CREATE TABLE "push_subscriptions" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "family_id" TEXT NOT NULL UNIQUE,
  "endpoint_hash" TEXT NOT NULL UNIQUE,
  "encrypted" TEXT NOT NULL,
  "locale" TEXT NOT NULL CHECK ("locale" IN ('fr', 'en'))
);
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

CREATE TABLE "push_deliveries" (
  "id" TEXT PRIMARY KEY,
  "subscription_id" TEXT NOT NULL REFERENCES "push_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "event" TEXT NOT NULL,
  "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  UNIQUE ("subscription_id", "event")
);
CREATE INDEX "push_deliveries_available_at_idx" ON "push_deliveries"("available_at");
