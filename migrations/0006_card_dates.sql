-- Whose each card is, and its closing and due days (CRED-02, CRED-12, ADR-0024).
-- What each column means is in docs/contracts/database.odcs.yaml.

ALTER TABLE cards ADD COLUMN owner TEXT;

CREATE TABLE card_dates (
  card_id TEXT NOT NULL REFERENCES cards (id),
  from_month TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id),
  closing_day INTEGER NOT NULL,
  due_day INTEGER NOT NULL,
  dollars_day INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (card_id, from_month),
  CHECK (closing_day BETWEEN 1 AND 31 AND due_day BETWEEN 1 AND 31),
  CHECK (dollars_day IS NULL OR dollars_day BETWEEN 1 AND 31)
);
