-- Assign product families to factories (same family may run in many factories).
CREATE TABLE IF NOT EXISTS core.factory_product_groups (
  factory_id uuid NOT NULL REFERENCES core.factories(id) ON DELETE CASCADE,
  product_group_id uuid NOT NULL REFERENCES core.product_groups(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (factory_id, product_group_id)
);

CREATE INDEX IF NOT EXISTS factory_product_groups_group_idx
  ON core.factory_product_groups (product_group_id);

-- Design boards are factory-scoped (artboard lives inside a production factory).
CREATE TABLE IF NOT EXISTS studio.design_boards_v2 (
  factory_id uuid NOT NULL REFERENCES core.factories(id) ON DELETE CASCADE,
  product_group_id uuid NOT NULL REFERENCES core.product_groups(id) ON DELETE CASCADE,
  document jsonb NOT NULL DEFAULT '{"nodes":[],"edges":[]}'::jsonb,
  updated_by uuid REFERENCES core.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (factory_id, product_group_id),
  CONSTRAINT design_boards_v2_assignment_fk
    FOREIGN KEY (factory_id, product_group_id)
    REFERENCES core.factory_product_groups (factory_id, product_group_id)
    ON DELETE CASCADE
);

DROP TABLE IF EXISTS studio.design_boards;
ALTER TABLE studio.design_boards_v2 RENAME TO design_boards;

CREATE INDEX IF NOT EXISTS design_boards_updated_at_idx ON studio.design_boards (updated_at DESC);

-- Machine bindings carry the factory that owns the board.
ALTER TABLE studio.machine_bindings
  ADD COLUMN IF NOT EXISTS factory_id uuid REFERENCES core.factories(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS machine_bindings_factory_group_idx
  ON studio.machine_bindings (factory_id, product_group_id);
