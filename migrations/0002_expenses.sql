-- The tables of delivery 1: users, categories, cards, expenses, what the app learns, dollar rates and downloads.
-- What each column means is in docs/contracts/database.odcs.yaml. Amounts are integer cents (ADR-0017).

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX users_email ON users (email);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  color TEXT NOT NULL,
  role TEXT CHECK (role IN ('debt', 'card_charges')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT,
  CHECK (role IS NULL OR archived_at IS NULL)
);
CREATE UNIQUE INDEX categories_name ON categories (user_id, name_key);
CREATE UNIQUE INDEX categories_role ON categories (user_id, role);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  archived_at TEXT
);
CREATE UNIQUE INDEX cards_name ON cards (user_id, name_key);

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  kind TEXT NOT NULL DEFAULT 'expense' CHECK (kind IN ('expense', 'owed')),
  phrase TEXT NOT NULL,
  detail TEXT,
  amount_cents INTEGER,
  currency TEXT NOT NULL DEFAULT 'ARS' CHECK (currency IN ('ARS', 'USD')),
  rate_cents INTEGER,
  rate_source TEXT CHECK (rate_source IN ('bancor', 'ciudad', 'manual')),
  rate_day TEXT,
  pesos_cents INTEGER,
  category_id TEXT REFERENCES categories (id),
  spent_on TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'account' CHECK (payment_method IN ('account', 'cash', 'card')),
  card_id TEXT REFERENCES cards (id),
  installments INTEGER NOT NULL DEFAULT 1,
  loaded_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  discarded_at TEXT,
  CHECK (installments >= 1),
  CHECK (card_id IS NULL OR payment_method = 'card'),
  CHECK (rate_cents IS NULL OR currency = 'USD')
);
CREATE INDEX expenses_day ON expenses (user_id, spent_on);

CREATE TABLE learned (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  kind TEXT NOT NULL CHECK (kind IN ('phrase', 'word')),
  text TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES categories (id),
  ambiguous INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  forgotten_at TEXT
);
CREATE UNIQUE INDEX learned_text ON learned (user_id, kind, text);
CREATE INDEX learned_changes ON learned (user_id, updated_at);

CREATE TABLE dollar_rates (
  bank TEXT PRIMARY KEY CHECK (bank IN ('bancor', 'ciudad')),
  rate_cents INTEGER NOT NULL,
  rate_day TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE TABLE downloads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  downloaded_at TEXT NOT NULL
);
CREATE INDEX downloads_last ON downloads (user_id, downloaded_at);

-- Whose change it was. NULL only in the rows of the template's notes example, which goes in row 8 of docs/PLAN.md.
ALTER TABLE audit_log ADD COLUMN user_id TEXT REFERENCES users (id);
