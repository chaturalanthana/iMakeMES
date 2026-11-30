ALTER TABLE core.locations
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES core.locations(id);

CREATE INDEX IF NOT EXISTS locations_parent_idx ON core.locations(parent_id);
CREATE INDEX IF NOT EXISTS locations_factory_kind_idx ON core.locations(factory_id, kind);
