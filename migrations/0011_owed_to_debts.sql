-- "Le debo a Pablo" was waiting to be completed (PHR-12). It passes to the debts with the same id, and the expense, which
-- never counted, is discarded.
CREATE TABLE waiting AS
SELECT id, user_id, TRIM(SUBSTR(detail, 11)) AS name, LOWER(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(TRIM(SUBSTR(detail, 11)),
  'á', 'a'), 'é', 'e'), 'í', 'i'), 'ó', 'o'), 'ú', 'u'), 'ü', 'u'), 'Á', 'a'), 'É', 'e'), 'Í', 'i'), 'Ó', 'o'), 'Ú', 'u'), 'Ñ', 'ñ')) AS name_key
FROM expenses
WHERE kind = 'owed' AND discarded_at IS NULL AND amount_cents > 0 AND detail LIKE 'Le debo a %' AND LENGTH(TRIM(SUBSTR(detail, 11))) BETWEEN 1 AND 40;

INSERT OR IGNORE INTO people (id, user_id, name, name_key, created_at, updated_at)
SELECT LOWER(HEX(RANDOMBLOB(4)) || '-' || HEX(RANDOMBLOB(2)) || '-4' || SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-a' || SUBSTR(HEX(RANDOMBLOB(2)), 2) || '-' || HEX(RANDOMBLOB(6))),
  user_id, UPPER(SUBSTR(name, 1, 1)) || SUBSTR(name, 2), name_key, STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now'), STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM waiting;

INSERT INTO debts (id, user_id, person_id, side, amount_cents, currency, owed_on, created_at, updated_at)
SELECT e.id, e.user_id, p.id, 'his', e.amount_cents, e.currency, e.spent_on, e.created_at, STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM waiting w JOIN expenses e ON e.id = w.id JOIN people p ON p.user_id = w.user_id AND p.name_key = w.name_key;

UPDATE expenses SET discarded_at = STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now'), version = version + 1
WHERE id IN (SELECT id FROM debts);

DROP TABLE waiting;
