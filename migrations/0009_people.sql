-- The people he shares expenses with, and which part of an expense is with each one (EXP-05, DEBT-01, ADR-0025).
-- What each column means is in docs/contracts/database.odcs.yaml.

CREATE TABLE people (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX people_name ON people (user_id, name_key);

ALTER TABLE expenses ADD COLUMN shares TEXT NOT NULL DEFAULT '[]';

-- The owner of a card is now one of them. The key is the name like `normalize` leaves it (web/rules/learned.js): lower case
-- and without accents.
CREATE TABLE card_owners AS
SELECT id AS card_id, user_id, TRIM(owner) AS name, LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(owner),
  'á', 'a'), 'é', 'e'), 'í', 'i'), 'ó', 'o'), 'ú', 'u'), 'ü', 'u'), 'Á', 'a'), 'É', 'e'), 'Í', 'i'), 'Ó', 'o'), 'Ú', 'u'), 'Ñ', 'ñ')) AS name_key
FROM cards WHERE owner IS NOT NULL;

INSERT OR IGNORE INTO people (id, user_id, name, name_key, created_at, updated_at)
SELECT LOWER(HEX(RANDOMBLOB(4)) || '-' || HEX(RANDOMBLOB(2)) || '-4' || SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-a' || SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-' || HEX(RANDOMBLOB(6))),
  user_id, name, name_key, STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now'), STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM card_owners;

ALTER TABLE cards ADD COLUMN owner_id TEXT REFERENCES people (id);
UPDATE cards SET owner_id = (
  SELECT p.id FROM card_owners o JOIN people p ON p.user_id = o.user_id AND p.name_key = o.name_key WHERE o.card_id = cards.id
);
ALTER TABLE cards DROP COLUMN owner;
DROP TABLE card_owners;
