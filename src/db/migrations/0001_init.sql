-- Shipp initial schema (US domestic v1)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'operator' CHECK (role IN ('admin', 'operator')),
  token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT REFERENCES users(id),
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invites_email ON invites(email);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  street1 TEXT NOT NULL,
  street2 TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  zip TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'US',
  is_default INTEGER NOT NULL DEFAULT 0,
  validated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT,
  email TEXT COLLATE NOCASE,
  phone TEXT,
  street1 TEXT NOT NULL,
  street2 TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  zip TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'US',
  identity_key TEXT NOT NULL UNIQUE,
  address_hash TEXT NOT NULL,
  notes TEXT,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name);
CREATE INDEX IF NOT EXISTS idx_contacts_email ON contacts(email);
CREATE INDEX IF NOT EXISTS idx_contacts_address ON contacts(address_hash);

CREATE TABLE IF NOT EXISTS package_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  length_in REAL NOT NULL,
  width_in REAL NOT NULL,
  height_in REAL NOT NULL,
  weight_oz REAL NOT NULL,
  last_used_at TEXT NOT NULL,
  use_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (length_in, width_in, height_in, weight_oz)
);

CREATE TABLE IF NOT EXISTS manifests (
  id TEXT PRIMARY KEY,
  manifest_date TEXT NOT NULL,
  carrier TEXT NOT NULL DEFAULT 'USPS',
  r2_key TEXT,
  shipment_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_manifests_date ON manifests(manifest_date);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  public_token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'purchased', 'in_transit', 'out_for_delivery', 'delivered', 'exception', 'returned', 'voided')),
  mode TEXT NOT NULL DEFAULT 'label' CHECK (mode IN ('label', 'external')),
  parent_shipment_id TEXT REFERENCES shipments(id),
  is_return INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES users(id),
  from_location_id TEXT REFERENCES locations(id),
  contact_id TEXT REFERENCES contacts(id),
  address_snapshot TEXT,
  rate_snapshot TEXT,
  carrier TEXT,
  service TEXT,
  amount_cents INTEGER,
  currency TEXT NOT NULL DEFAULT 'USD',
  tracking_number TEXT,
  tracking_url TEXT,
  label_key TEXT,
  label_format TEXT,
  commercial_invoice_key TEXT,
  shippo_shipment_id TEXT,
  shippo_transaction_id TEXT,
  shippo_rate_id TEXT,
  external_carrier TEXT,
  signature_required INTEGER NOT NULL DEFAULT 0,
  insured INTEGER NOT NULL DEFAULT 0,
  declared_value_cents INTEGER,
  contents TEXT,
  notes TEXT,
  manifest_id TEXT,
  manifested_at TEXT,
  purchased_at TEXT,
  delivered_at TEXT,
  canceled_at TEXT,
  status_detail TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status);
CREATE INDEX IF NOT EXISTS idx_shipments_created ON shipments(created_at);
CREATE INDEX IF NOT EXISTS idx_shipments_tracking ON shipments(tracking_number);
CREATE INDEX IF NOT EXISTS idx_shipments_contact ON shipments(contact_id);
CREATE INDEX IF NOT EXISTS idx_shipments_parent ON shipments(parent_shipment_id);

CREATE TABLE IF NOT EXISTS shipment_packages (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  preset_id TEXT REFERENCES package_presets(id),
  length_in REAL NOT NULL,
  width_in REAL NOT NULL,
  height_in REAL NOT NULL,
  weight_oz REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipment_packages_shipment ON shipment_packages(shipment_id);

CREATE TABLE IF NOT EXISTS tracking_events (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  status_detail TEXT,
  message TEXT,
  location TEXT,
  occurred_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'shippo',
  raw TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (shipment_id, status, occurred_at)
);
CREATE INDEX IF NOT EXISTS idx_tracking_shipment ON tracking_events(shipment_id, occurred_at);

CREATE TABLE IF NOT EXISTS notification_outbox (
  id TEXT PRIMARY KEY,
  shipment_id TEXT REFERENCES shipments(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  template TEXT NOT NULL,
  recipient TEXT NOT NULL,
  recipient_type TEXT NOT NULL CHECK (recipient_type IN ('shipper', 'recipient', 'admin')),
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  sent_at TEXT,
  provider_message_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (shipment_id, event_key, recipient)
);
CREATE INDEX IF NOT EXISTS idx_outbox_status ON notification_outbox(status, next_attempt_at);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  event_id TEXT UNIQUE,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  processed_at TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  meta TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES
  ('company_name', 'Shipp', datetime('now')),
  ('default_label_format', 'pdf_letter', datetime('now')),
  ('default_signature', '0', datetime('now')),
  ('default_insurance', '0', datetime('now')),
  ('carriers', 'USPS,UPS,FedEx', datetime('now')),
  ('public_tracking', '1', datetime('now')),
  ('tracking_notifications', '1', datetime('now')),
  ('support_email', '', datetime('now'));
