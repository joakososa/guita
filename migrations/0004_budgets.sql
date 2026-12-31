-- His months and what he estimates in each one (BUD, ADR-0023).
-- What each column means is in docs/contracts/database.odcs.yaml. Amounts are integer cents of a peso (ADR-0017).

CREATE TABLE budgets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  started_on TEXT NOT NULL,
  salary_cents INTEGER NOT NULL,
  cards_cents INTEGER NOT NULL DEFAULT 0,
  savings_cents INTEGER NOT NULL DEFAULT 0,
  confirmed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  discarded_at TEXT,
  CHECK (salary_cents >= 0 AND cards_cents >= 0 AND savings_cents >= 0)
);
CREATE UNIQUE INDEX budgets_day ON budgets (user_id, started_on) WHERE discarded_at IS NULL;
CREATE UNIQUE INDEX budgets_draft ON budgets (user_id) WHERE confirmed_at IS NULL AND discarded_at IS NULL;

CREATE TABLE estimates (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  budget_id TEXT NOT NULL REFERENCES budgets (id),
  category_id TEXT NOT NULL REFERENCES categories (id),
  cents INTEGER NOT NULL,
  planned INTEGER NOT NULL,
  ongoing INTEGER NOT NULL DEFAULT 0,
  reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (cents >= 0),
  CHECK (planned = 0 OR (ongoing = 0 AND reason IS NULL))
);
CREATE UNIQUE INDEX estimates_planned ON estimates (budget_id, category_id) WHERE planned = 1;
CREATE INDEX estimates_budget ON estimates (user_id, budget_id);
