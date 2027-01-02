-- What is owed without any money having moved (DEBT-04, DEBT-08, ADR-0025).
-- What each column means is in docs/contracts/database.odcs.yaml. Amounts are integer cents (ADR-0017).

CREATE TABLE debts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  person_id TEXT NOT NULL REFERENCES people (id),
  side TEXT NOT NULL CHECK (side IN ('his', 'theirs')),
  detail TEXT,
  category_id TEXT REFERENCES categories (id),
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('ARS', 'USD')),
  owed_on TEXT NOT NULL,
  due_on TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  discarded_at TEXT,
  CHECK (amount_cents > 0),
  CHECK (category_id IS NULL OR side = 'his')
);
CREATE INDEX debts_user ON debts (user_id);
