-- The payments he made, the taxes and charges of each statement and his card rules (CRED-06 to CRED-08, ADR-0024), and
-- which months have the cards inside their estimates (BUD-23).
-- What each column means is in docs/contracts/database.odcs.yaml. Amounts are integer cents of a peso (ADR-0017).

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  card_id TEXT REFERENCES cards (id),
  recurring_id TEXT REFERENCES recurring (id),
  month TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('ARS', 'USD')),
  paid_on TEXT NOT NULL,
  pesos_cents INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  discarded_at TEXT,
  CHECK ((card_id IS NULL) <> (recurring_id IS NULL)),
  CHECK (pesos_cents IS NULL OR pesos_cents > 0)
);
CREATE UNIQUE INDEX payments_card ON payments (card_id, month, currency) WHERE card_id IS NOT NULL AND discarded_at IS NULL;
CREATE UNIQUE INDEX payments_recurring ON payments (recurring_id, month) WHERE recurring_id IS NOT NULL AND discarded_at IS NULL;
CREATE INDEX payments_user ON payments (user_id);

CREATE TABLE statement_charges (
  card_id TEXT NOT NULL REFERENCES cards (id),
  month TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  cents INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (card_id, month),
  CHECK (cents >= 0)
);

CREATE TABLE card_rules (
  user_id TEXT PRIMARY KEY REFERENCES users (id),
  large_cents INTEGER,
  limit_cents INTEGER,
  dollars INTEGER NOT NULL DEFAULT 1,
  subscriptions INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  CHECK (large_cents IS NULL OR large_cents > 0),
  CHECK (limit_cents IS NULL OR limit_cents > 0)
);

ALTER TABLE budgets ADD COLUMN cards_inside INTEGER NOT NULL DEFAULT 0;
