-- Factory-scoped workstation definitions (shared across product families in the factory).
CREATE TABLE IF NOT EXISTS studio.factory_workstations (
  factory_id uuid NOT NULL REFERENCES core.factories(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES core.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (factory_id, code)
);

CREATE INDEX IF NOT EXISTS factory_workstations_factory_updated_idx
  ON studio.factory_workstations (factory_id, updated_at DESC);
