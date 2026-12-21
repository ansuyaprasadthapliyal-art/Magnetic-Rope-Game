-- Magnetic Rope Game — Persist Google profile avatar URL on users table
-- Enables instant player-search results with circular profile images at $0 extra cost.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar_url TEXT;
