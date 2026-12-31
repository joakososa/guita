-- Sub-categories (CAT-07) and key words (CAT-09), in the same table as the categories (ADR-0022).

-- The category it is inside; NULL = it is a category itself. Only one level: the server refuses a sub-category as a parent.
ALTER TABLE categories ADD COLUMN parent_id TEXT REFERENCES categories (id);
-- His key words, as he writes them: a JSON list of texts.
ALTER TABLE categories ADD COLUMN keywords TEXT NOT NULL DEFAULT '[]';
CREATE INDEX categories_parent ON categories (parent_id);
