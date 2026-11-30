CREATE TABLE IF NOT EXISTS studio.machine_bindings (
  machine_code_key text PRIMARY KEY,
  machine_code text NOT NULL,
  product_group_id uuid NOT NULL REFERENCES core.product_groups(id) ON DELETE CASCADE,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS machine_bindings_product_group_idx
  ON studio.machine_bindings (product_group_id);
