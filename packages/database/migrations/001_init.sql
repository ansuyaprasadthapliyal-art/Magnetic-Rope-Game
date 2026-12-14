-- Magnetic Rope Game — Initial PostgreSQL Schema

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username        VARCHAR(32) UNIQUE NOT NULL,
    auth_provider   VARCHAR(16) NOT NULL, -- 'GUEST', 'APPLE', 'GOOGLE', 'DISCORD'
    provider_sub    VARCHAR(128),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (auth_provider, provider_sub)
);

CREATE TABLE IF NOT EXISTS player_ratings (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pool_key        VARCHAR(32) NOT NULL,
    mmr             INT NOT NULL DEFAULT 1000,
    rd              INT NOT NULL DEFAULT 350,
    wins            INT NOT NULL DEFAULT 0,
    losses          INT NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, pool_key)
);

CREATE TABLE IF NOT EXISTS matches (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mode            VARCHAR(24) NOT NULL,
    rope_size       VARCHAR(16) NOT NULL,
    surface_theme   VARCHAR(16) NOT NULL,
    winner_id       UUID REFERENCES users(id),
    total_turns     INT NOT NULL,
    duration_sec    INT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS match_players (
    match_id        UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seat_index      SMALLINT NOT NULL,
    mmr_before      INT,
    mmr_after       INT,
    placement_rank  SMALLINT NOT NULL,
    PRIMARY KEY (match_id, user_id)
);

CREATE TABLE IF NOT EXISTS match_replays (
    match_id        UUID PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    physics_version VARCHAR(16) NOT NULL,
    match_seed      BIGINT NOT NULL,
    config_json     JSONB NOT NULL,
    inputs_json     JSONB NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_cosmetics (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id         VARCHAR(64) NOT NULL,
    item_type       VARCHAR(16) NOT NULL,
    equipped        BOOLEAN NOT NULL DEFAULT FALSE,
    acquired_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_created_at ON matches (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ratings_leaderboard ON player_ratings (pool_key, mmr DESC);
