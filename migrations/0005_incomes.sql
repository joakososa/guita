-- The other incomes of a month (BUD-18, BUD-19, ADR-0023), and which categories have a pace (BUD-16).
-- What each column means is in docs/contracts/database.odcs.yaml. Amounts are integer cents of a peso (ADR-0017).

CREATE TABLE incomes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  budget_id TEXT NOT NULL REFERENCES budgets (id),
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('other', 'left_over')),
  cents INTEGER NOT NULL,
  received_on TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  discarded_at TEXT,
  CHECK (cents > 0)
);
CREATE UNIQUE INDEX incomes_left_over ON incomes (budget_id) WHERE kind = 'left_over' AND discarded_at IS NULL;
CREATE INDEX incomes_budget ON incomes (user_id, budget_id);

ALTER TABLE categories ADD COLUMN paced INTEGER NOT NULL DEFAULT 1;
