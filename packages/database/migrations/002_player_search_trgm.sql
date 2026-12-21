-- Magnetic Rope Game — Fast Fuzzy Player Username Search (Zero Extra Cost)
-- Uses PostgreSQL's built-in pg_trgm extension + GIN index for Elasticsearch-like
-- prefix/substring/typo-tolerant search directly inside Neon Postgres.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_users_username_trgm
  ON users USING gin (LOWER(username) gin_trgm_ops);
