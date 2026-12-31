-- What repeats every month (CRED-03, ADR-0024), and the instalments that come from before Guita (CRED-14).
-- What each column means is in docs/contracts/database.odcs.yaml. Amounts are integer cents (ADR-0017).

CREATE TABLE recurring (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  detail TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories (id),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('account', 'cash', 'card')),
  card_id TEXT REFERENCES cards (id),
  currency TEXT NOT NULL DEFAULT 'ARS' CHECK (currency IN ('ARS', 'USD')),
  due_day INTEGER,
  from_month TEXT NOT NULL,
  until_month TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  CHECK ((payment_method = 'card') = (card_id IS NOT NULL)),
  CHECK (due_day IS NULL OR (due_day BETWEEN 1 AND 31 AND card_id IS NULL))
);
CREATE INDEX recurring_user ON recurring (user_id);

CREATE TABLE recurring_amounts (
  recurring_id TEXT NOT NULL REFERENCES recurring (id),
  from_month TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  cents INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (recurring_id, from_month),
  CHECK (cents > 0)
);

ALTER TABLE expenses ADD COLUMN from_month TEXT;
