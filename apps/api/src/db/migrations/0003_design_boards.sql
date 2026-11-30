CREATE TABLE IF NOT EXISTS studio.design_boards (
  product_group_id uuid PRIMARY KEY REFERENCES core.product_groups(id) ON DELETE CASCADE,
  document jsonb NOT NULL DEFAULT '{"nodes":[],"edges":[]}'::jsonb,
  updated_by uuid REFERENCES core.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS design_boards_updated_at_idx ON studio.design_boards (updated_at DESC);
