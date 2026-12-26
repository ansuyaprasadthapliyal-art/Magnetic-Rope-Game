-- Magnetic Rope Game — 8-Digit Random Numeric Player UID & 40-Friend System
-- Safe to run multiple times (idempotent).

ALTER TABLE users ADD COLUMN IF NOT EXISTS player_uid BIGINT;

-- Ensure uniqueness (index created only if missing)
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_player_uid
  ON users (player_uid)
  WHERE player_uid IS NOT NULL;

-- Backfill existing users who do not yet have an 8-digit random numeric UID (10000000..99999999)
DO $$
DECLARE
  rec RECORD;
  candidate BIGINT;
  attempts INT;
BEGIN
  FOR rec IN SELECT id FROM users WHERE player_uid IS NULL LOOP
    attempts := 0;
    LOOP
      attempts := attempts + 1;
      candidate := 10000000 + floor(random() * 90000000)::BIGINT;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE player_uid = candidate);
      IF attempts > 50 THEN
        RAISE EXCEPTION 'Could not allocate unique 8-digit player_uid for user %', rec.id;
      END IF;
    END LOOP;
    UPDATE users SET player_uid = candidate WHERE id = rec.id;
  END LOOP;
END $$;

-- Canonical friendships table: always store user_id < friend_id so duplicates are impossible.
CREATE TABLE IF NOT EXISTS friendships (
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        VARCHAR(16) NOT NULL CHECK (status IN ('PENDING', 'ACCEPTED', 'BLOCKED')),
  requested_by  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id < friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_user_status ON friendships (user_id, status);
CREATE INDEX IF NOT EXISTS idx_friendships_friend_status ON friendships (friend_id, status);
