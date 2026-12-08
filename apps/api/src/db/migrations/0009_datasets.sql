-- Global selection datasets (Shifts, Machine operators, Categories, …)
-- referenced by IN/OUT form choice fields.
CREATE TABLE IF NOT EXISTS studio.datasets (
  id uuid PRIMARY KEY,
  code text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by uuid REFERENCES core.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS datasets_code_key ON studio.datasets (code);
