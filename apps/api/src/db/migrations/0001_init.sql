CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS core;
CREATE SCHEMA IF NOT EXISTS studio;
CREATE SCHEMA IF NOT EXISTS ledger;
CREATE SCHEMA IF NOT EXISTS ops;
CREATE SCHEMA IF NOT EXISTS sync;
CREATE SCHEMA IF NOT EXISTS integration;

CREATE TABLE core.users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  pin_hash text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE core.roles (
  id uuid PRIMARY KEY,
  key text NOT NULL UNIQUE,
  name text NOT NULL
);

CREATE TABLE core.role_permissions (
  role_id uuid NOT NULL REFERENCES core.roles(id),
  permission text NOT NULL,
  PRIMARY KEY (role_id, permission)
);

CREATE TABLE core.role_assignments (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES core.users(id),
  role_id uuid NOT NULL REFERENCES core.roles(id),
  scope_type text NOT NULL,
  scope_id uuid
);

CREATE TABLE core.approval_limits (
  id uuid PRIMARY KEY,
  role_id uuid NOT NULL REFERENCES core.roles(id),
  action text NOT NULL,
  max_quantity numeric(18,6) NOT NULL
);

CREATE TABLE core.sod_rules (
  id uuid PRIMARY KEY,
  action text NOT NULL,
  blocked_action text NOT NULL
);

CREATE TABLE core.factories (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE core.shopfloors (
  id uuid PRIMARY KEY,
  factory_id uuid NOT NULL REFERENCES core.factories(id),
  code text NOT NULL,
  name text NOT NULL,
  UNIQUE (factory_id, code)
);

CREATE TABLE core.workstations (
  id uuid PRIMARY KEY,
  shopfloor_id uuid NOT NULL REFERENCES core.shopfloors(id),
  code text NOT NULL,
  name text NOT NULL,
  UNIQUE (shopfloor_id, code)
);

CREATE TABLE core.machines (
  id uuid PRIMARY KEY,
  workstation_id uuid NOT NULL REFERENCES core.workstations(id),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  capabilities jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'idle',
  lease_epoch bigint NOT NULL DEFAULT 0
);

CREATE TABLE core.devices (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  factory_id uuid NOT NULL REFERENCES core.factories(id),
  workstation_id uuid REFERENCES core.workstations(id),
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE core.uoms (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL
);

CREATE TABLE core.uom_conversions (
  id uuid PRIMARY KEY,
  from_uom text NOT NULL,
  to_uom text NOT NULL,
  factor numeric(18,8) NOT NULL,
  UNIQUE (from_uom, to_uom)
);

CREATE TABLE core.materials (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  uom_code text NOT NULL,
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE core.locations (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  kind text NOT NULL,
  factory_id uuid NOT NULL REFERENCES core.factories(id),
  workstation_id uuid REFERENCES core.workstations(id)
);

CREATE TABLE core.products (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  uom_code text NOT NULL,
  tracking_mode text NOT NULL DEFAULT 'batch',
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE core.product_groups (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  published_version_id uuid
);

CREATE TABLE core.product_group_products (
  group_id uuid NOT NULL REFERENCES core.product_groups(id),
  product_id uuid NOT NULL REFERENCES core.products(id),
  PRIMARY KEY (group_id, product_id)
);

CREATE TABLE core.number_sequences (
  name text PRIMARY KEY,
  pattern text NOT NULL,
  next_value bigint NOT NULL
);

CREATE TABLE core.batch_sizing_rules (
  id uuid PRIMARY KEY,
  product_group_id uuid NOT NULL REFERENCES core.product_groups(id),
  max_qty numeric(18,6) NOT NULL,
  uom_code text NOT NULL
);

CREATE TABLE core.work_orders (
  id uuid PRIMARY KEY,
  number text NOT NULL UNIQUE,
  source text NOT NULL,
  external_ref text,
  fingerprint text NOT NULL,
  product_id uuid NOT NULL REFERENCES core.products(id),
  product_group_id uuid REFERENCES core.product_groups(id),
  factory_id uuid NOT NULL REFERENCES core.factories(id),
  qty numeric(18,6) NOT NULL,
  uom_code text NOT NULL,
  status text NOT NULL,
  tracking_mode text NOT NULL,
  due_date date,
  created_by uuid REFERENCES core.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX work_orders_external_ref ON core.work_orders (source, external_ref) WHERE external_ref IS NOT NULL;

CREATE TABLE core.work_order_lines (
  id uuid PRIMARY KEY,
  work_order_id uuid NOT NULL REFERENCES core.work_orders(id),
  line_no integer NOT NULL,
  material_id uuid NOT NULL REFERENCES core.materials(id),
  qty numeric(18,6) NOT NULL,
  uom_code text NOT NULL,
  direction text NOT NULL
);

CREATE TABLE core.work_order_change_requests (
  id uuid PRIMARY KEY,
  work_order_id uuid NOT NULL REFERENCES core.work_orders(id),
  payload jsonb NOT NULL,
  status text NOT NULL,
  reason text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE core.batches (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  work_order_id uuid NOT NULL REFERENCES core.work_orders(id),
  product_id uuid NOT NULL REFERENCES core.products(id),
  qty numeric(18,6) NOT NULL,
  uom_code text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE core.pieces (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE,
  batch_id uuid NOT NULL REFERENCES core.batches(id),
  work_order_id uuid NOT NULL REFERENCES core.work_orders(id),
  serial text NOT NULL,
  status text NOT NULL
);

CREATE TABLE core.jobs (
  id uuid PRIMARY KEY,
  work_order_id uuid NOT NULL REFERENCES core.work_orders(id),
  batch_id uuid NOT NULL REFERENCES core.batches(id),
  flow_node_id text NOT NULL,
  workstation_id uuid REFERENCES core.workstations(id),
  config_version_id uuid NOT NULL,
  status text NOT NULL,
  qty_target numeric(18,6) NOT NULL
);

CREATE TABLE core.machine_assignments (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES core.jobs(id),
  machine_id uuid NOT NULL REFERENCES core.machines(id),
  status text NOT NULL,
  started_at timestamptz,
  ended_at timestamptz
);

CREATE UNIQUE INDEX machine_one_active_job ON core.machine_assignments (machine_id) WHERE status = 'active';

CREATE TABLE core.machine_leases (
  id uuid PRIMARY KEY,
  machine_id uuid NOT NULL REFERENCES core.machines(id),
  device_id uuid NOT NULL REFERENCES core.devices(id),
  user_id uuid NOT NULL REFERENCES core.users(id),
  epoch bigint NOT NULL,
  valid_until timestamptz NOT NULL,
  status text NOT NULL,
  revoked_at timestamptz
);

CREATE UNIQUE INDEX machine_one_active_lease ON core.machine_leases (machine_id) WHERE status = 'active';

CREATE TABLE core.material_reservations (
  id uuid PRIMARY KEY,
  lease_id uuid NOT NULL REFERENCES core.machine_leases(id),
  job_id uuid NOT NULL REFERENCES core.jobs(id),
  material_id uuid NOT NULL REFERENCES core.materials(id),
  location_id uuid NOT NULL REFERENCES core.locations(id),
  qty numeric(18,6) NOT NULL,
  remaining numeric(18,6) NOT NULL,
  expires_at timestamptz NOT NULL,
  status text NOT NULL
);

CREATE TABLE core.audit_log (
  id uuid PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  reason text,
  detail jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE core.idempotency_keys (
  key text NOT NULL,
  actor_id uuid NOT NULL,
  request_hash text NOT NULL,
  status_code integer NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, key)
);

CREATE TABLE core.signing_keys (
  id text PRIMARY KEY,
  public_jwk jsonb NOT NULL,
  private_jwk jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE core.offline_policies (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES core.users(id),
  device_id uuid NOT NULL REFERENCES core.devices(id),
  expires_at timestamptz NOT NULL,
  payload jsonb NOT NULL,
  signature text NOT NULL
);

CREATE TABLE studio.config_drafts (
  id uuid PRIMARY KEY,
  product_group_id uuid NOT NULL REFERENCES core.product_groups(id),
  document jsonb NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE studio.config_versions (
  id uuid PRIMARY KEY,
  product_group_id uuid NOT NULL REFERENCES core.product_groups(id),
  version_no integer NOT NULL,
  status text NOT NULL,
  document jsonb NOT NULL,
  content_hash text NOT NULL,
  warnings jsonb NOT NULL DEFAULT '[]',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  UNIQUE (product_group_id, version_no)
);

ALTER TABLE core.product_groups
  ADD CONSTRAINT product_groups_published_fk
  FOREIGN KEY (published_version_id) REFERENCES studio.config_versions(id);

CREATE TABLE studio.config_reviews (
  id uuid PRIMARY KEY,
  version_id uuid NOT NULL REFERENCES studio.config_versions(id),
  reviewer_id uuid NOT NULL REFERENCES core.users(id),
  decision text NOT NULL,
  comment text,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE studio.field_catalog (
  field_id text PRIMARY KEY,
  field_key text NOT NULL,
  label text NOT NULL,
  data_type text NOT NULL,
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE studio.field_column_map (
  field_id text PRIMARY KEY REFERENCES studio.field_catalog(field_id),
  column_name text NOT NULL UNIQUE,
  data_type text NOT NULL,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE studio.templates (
  id uuid PRIMARY KEY,
  name text NOT NULL UNIQUE,
  document jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE studio.runtime_bundles (
  id uuid PRIMARY KEY,
  version_id uuid NOT NULL REFERENCES studio.config_versions(id),
  workstation_id uuid NOT NULL REFERENCES core.workstations(id),
  document jsonb NOT NULL,
  UNIQUE (version_id, workstation_id)
);

CREATE TABLE ledger.production_events (
  event_id uuid NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  event_type text NOT NULL,
  status text NOT NULL,
  reverses_event_id uuid,
  replaces_event_id uuid,
  related_event_ids uuid[],
  occurred_at timestamptz NOT NULL,
  device_id uuid,
  local_sequence bigint,
  lease_epoch bigint,
  policy_id uuid,
  factory_id uuid,
  shopfloor_id uuid,
  workstation_id uuid,
  machine_id uuid,
  work_order_id uuid,
  job_id uuid,
  assignment_id uuid,
  product_id uuid,
  product_group_id uuid,
  batch_id uuid,
  piece_id uuid,
  source_batch_ids uuid[],
  source_piece_ids uuid[],
  material_id uuid,
  supplier_lot text,
  erp_lot text,
  quantity numeric(18,6),
  uom text,
  base_quantity numeric(18,6),
  base_uom text,
  from_location_id uuid,
  to_location_id uuid,
  transfer_id uuid,
  accepted_qty numeric(18,6),
  rejected_qty numeric(18,6),
  discrepancy_reason text,
  qc_grade text,
  qc_result text,
  hold_id uuid,
  scrap_qty numeric(18,6),
  scrap_reason text,
  rework_loop integer,
  operator_id uuid,
  approver_id uuid,
  override_flag boolean NOT NULL DEFAULT false,
  override_reason text,
  config_version_id uuid,
  rule_version_hash text,
  integration_source text,
  external_ref text,
  edge_id text,
  flow_node_id text,
  receipt_mode text,
  tracking_mode text,
  remaining_qty numeric(18,6),
  resolution_of uuid,
  resolution_decision text,
  reason text,
  batch_code text,
  machine_code text,
  product_code text,
  material_code text,
  operator_code text,
  factory_code text,
  reservation_id uuid,
  sync_batch_id uuid,
  input_qty numeric(18,6),
  output_qty numeric(18,6),
  sample_size numeric(18,6),
  measured_value numeric(18,6),
  tolerance_min numeric(18,6),
  tolerance_max numeric(18,6),
  downtime_code text,
  signature_ref text,
  photo_ref text,
  extra jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (event_id, received_at)
) PARTITION BY RANGE (received_at);

CREATE INDEX production_events_event_id ON ledger.production_events (event_id);
CREATE INDEX production_events_machine ON ledger.production_events (machine_id, received_at);
CREATE INDEX production_events_job ON ledger.production_events (job_id, received_at);
CREATE INDEX production_events_order ON ledger.production_events (work_order_id, received_at);
CREATE INDEX production_events_batch ON ledger.production_events (batch_id);

CREATE TABLE ledger.event_receipts (
  event_id uuid PRIMARY KEY,
  status text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION ledger.reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger is append-only' USING ERRCODE = '55000';
END $$;

CREATE OR REPLACE FUNCTION ledger.ensure_partition(ts timestamptz) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  start_month date := date_trunc('month', ts)::date;
  part text := 'production_events_' || to_char(start_month, 'YYYY_MM');
  trig text := part || '_append_only';
BEGIN
  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS ledger.%I PARTITION OF ledger.production_events FOR VALUES FROM (%L) TO (%L)',
    part, start_month, (start_month + interval '1 month')::date
  );
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE t.tgname = trig AND c.relname = part
  ) THEN
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON ledger.%I FOR EACH ROW EXECUTE FUNCTION ledger.reject_mutation()',
      trig, part
    );
  END IF;
END $$;

SELECT ledger.ensure_partition(now() - interval '1 month');
SELECT ledger.ensure_partition(now());
SELECT ledger.ensure_partition(now() + interval '1 month');
SELECT ledger.ensure_partition(now() + interval '2 month');

CREATE TABLE ops.machine_state (
  machine_id uuid PRIMARY KEY REFERENCES core.machines(id),
  status text NOT NULL,
  current_job_id uuid,
  current_assignment_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ops.job_progress (
  job_id uuid PRIMARY KEY REFERENCES core.jobs(id),
  consumed numeric(18,6) NOT NULL DEFAULT 0,
  produced numeric(18,6) NOT NULL DEFAULT 0,
  scrapped numeric(18,6) NOT NULL DEFAULT 0,
  transferred numeric(18,6) NOT NULL DEFAULT 0,
  remaining numeric(18,6) NOT NULL DEFAULT 0,
  target_qty numeric(18,6) NOT NULL DEFAULT 0,
  input_qty numeric(18,6) NOT NULL DEFAULT 0,
  status text NOT NULL
);

CREATE TABLE ops.inventory_balances (
  id uuid PRIMARY KEY,
  material_id uuid NOT NULL,
  batch_id uuid,
  batch_key uuid GENERATED ALWAYS AS (COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED,
  location_id uuid NOT NULL,
  bucket text NOT NULL,
  qty numeric(18,6) NOT NULL DEFAULT 0,
  UNIQUE (material_id, batch_key, location_id, bucket)
);

CREATE TABLE ops.transfers (
  id uuid PRIMARY KEY,
  dispatch_event_id uuid NOT NULL,
  work_order_id uuid,
  source_job_id uuid,
  dest_job_id uuid,
  edge_id text,
  material_id uuid,
  batch_id uuid,
  from_location_id uuid,
  to_location_id uuid,
  qty numeric(18,6) NOT NULL,
  received_qty numeric(18,6) NOT NULL DEFAULT 0,
  rejected_qty numeric(18,6) NOT NULL DEFAULT 0,
  receipt_mode text NOT NULL,
  status text NOT NULL
);

CREATE TABLE ops.genealogy_edges (
  id uuid PRIMARY KEY,
  parent_batch_id uuid,
  child_batch_id uuid,
  parent_piece_id uuid,
  child_piece_id uuid,
  qty numeric(18,6),
  event_id uuid NOT NULL
);

CREATE TABLE ops.shift_summaries (
  id uuid PRIMARY KEY,
  factory_id uuid NOT NULL,
  day date NOT NULL,
  produced numeric(18,6) NOT NULL DEFAULT 0,
  consumed numeric(18,6) NOT NULL DEFAULT 0,
  scrapped numeric(18,6) NOT NULL DEFAULT 0,
  UNIQUE (factory_id, day)
);

CREATE TABLE sync.change_feed (
  seq bigserial PRIMARY KEY,
  scope_factory_id uuid,
  entity text NOT NULL,
  entity_id uuid NOT NULL,
  payload jsonb NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sync.device_cursors (
  device_id uuid PRIMARY KEY REFERENCES core.devices(id),
  cursor bigint NOT NULL
);

CREATE TABLE sync.attachments (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL,
  sha256 text NOT NULL,
  size_bytes bigint NOT NULL,
  mime text NOT NULL,
  status text NOT NULL,
  received_bytes bigint NOT NULL DEFAULT 0
);

CREATE TABLE sync.attachment_chunks (
  attachment_id uuid NOT NULL REFERENCES sync.attachments(id),
  chunk_no integer NOT NULL,
  PRIMARY KEY (attachment_id, chunk_no)
);

CREATE TABLE sync.conflicts (
  id uuid PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE,
  reason text NOT NULL,
  status text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE integration.outbox (
  id uuid PRIMARY KEY,
  type text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text
);

CREATE TABLE integration.webhook_subscriptions (
  id uuid PRIMARY KEY,
  url text NOT NULL,
  secret text NOT NULL,
  events text[] NOT NULL,
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE integration.webhook_deliveries (
  id uuid PRIMARY KEY,
  outbox_id uuid NOT NULL REFERENCES integration.outbox(id),
  subscription_id uuid NOT NULL REFERENCES integration.webhook_subscriptions(id),
  status text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  response_status integer,
  last_error text
);

CREATE TABLE integration.import_batches (
  id uuid PRIMARY KEY,
  filename text NOT NULL,
  status text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  summary jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE integration.import_rows (
  id uuid PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES integration.import_batches(id),
  row_no integer NOT NULL,
  raw jsonb NOT NULL,
  errors jsonb NOT NULL DEFAULT '[]',
  work_order_id uuid
);

CREATE TABLE integration.clients (
  id uuid PRIMARY KEY,
  client_id text NOT NULL UNIQUE,
  name text NOT NULL,
  secret_hash text NOT NULL,
  scopes text[] NOT NULL,
  status text NOT NULL DEFAULT 'active'
);

INSERT INTO core.number_sequences (name, pattern, next_value) VALUES
  ('work_order', 'WO{FAC}{YY}{SEQ:5}', 1),
  ('batch', '{FAC}{YY}{SEQ:5}', 1),
  ('piece', 'P{FAC}{YY}{SEQ:6}', 1);

INSERT INTO core.uoms (id, code, name) VALUES
  ('11111111-1111-4111-8111-111111111111', 'KG', 'Kilogram'),
  ('22222222-2222-4222-8222-222222222222', 'PCS', 'Piece'),
  ('33333333-3333-4333-8333-333333333333', 'M', 'Metre');

INSERT INTO core.sod_rules (id, action, blocked_action) VALUES
  ('44444444-4444-4444-8444-444444444444', 'QC_HOLD', 'QC_RELEASE');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'imake_app') THEN
    CREATE ROLE imake_app LOGIN PASSWORD 'imake';
  END IF;
END $$;

GRANT USAGE ON SCHEMA core, studio, ledger, ops, sync, integration TO imake_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA core, studio, ops, sync, integration TO imake_app;
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA ledger TO imake_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA sync TO imake_app;
