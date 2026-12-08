ALTER TABLE core.products
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'FG';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_kind_check'
  ) THEN
    ALTER TABLE core.products
      ADD CONSTRAINT products_kind_check CHECK (kind IN ('FG', 'SFG'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS products_kind_idx ON core.products (kind);
