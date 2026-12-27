ALTER TABLE "orders"
  ADD COLUMN "tax_cents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "tax_lines" JSONB NOT NULL DEFAULT '[]',
  ADD CONSTRAINT "orders_tax_amount" CHECK ("tax_cents" >= 0 AND "tax_cents" <= "total_cents"),
  ADD CONSTRAINT "orders_tax_lines" CHECK (jsonb_typeof("tax_lines") = 'array');
