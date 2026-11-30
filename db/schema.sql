-- Forever Tracker schema. Safe to run repeatedly (npm run db:migrate).

CREATE TABLE IF NOT EXISTS users (
  id               SERIAL PRIMARY KEY,
  bnet_id          BIGINT UNIQUE,            -- null only for local dev logins
  battletag        TEXT NOT NULL,
  handle           TEXT NOT NULL UNIQUE,     -- url-safe battletag, used in share links
  access_token     TEXT,                     -- Battle.net user token (wow.profile), ~24h
  token_expires_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pools (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  region      TEXT NOT NULL,
  ruleset     TEXT NOT NULL,
  is_public   BOOLEAN NOT NULL DEFAULT TRUE,
  guest_name  TEXT,                          -- null = your own warband; else whose characters these are
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS characters (
  id          TEXT PRIMARY KEY,              -- uuid generated in the browser
  pool_id     INTEGER NOT NULL REFERENCES pools(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,              -- 0 = main
  forename    TEXT NOT NULL,
  surname     TEXT NOT NULL DEFAULT '',
  faction     TEXT NOT NULL,
  race        TEXT NOT NULL,
  class       TEXT NOT NULL,
  gender      TEXT NOT NULL,
  level       INTEGER NOT NULL DEFAULT 1,
  professions JSONB NOT NULL DEFAULT '{}',   -- { "tailoring": 300, "cooking": 75 }
  api_name    TEXT,                          -- armory slug ("loki-bane"); null = manual only
  api_realm   TEXT,                          -- unused: Forever characters have no realm
  pvp         JSONB,                         -- { "rank": 3, "kills": 120 } from the armory
  synced_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS characters_pool_idx ON characters (pool_id, position);

-- Added November 2026: PvP rank and honorable kills from the armory.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS pvp JSONB;

-- Added November 2026: guest warbands. One warband of your own per region +
-- ruleset, plus any number of named guest warbands tracking someone else.
ALTER TABLE pools ADD COLUMN IF NOT EXISTS guest_name TEXT;
ALTER TABLE pools DROP CONSTRAINT IF EXISTS pools_user_id_region_ruleset_key;
CREATE UNIQUE INDEX IF NOT EXISTS pools_own_idx ON pools (user_id, region, ruleset) WHERE guest_name IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS pools_guest_idx ON pools (user_id, region, ruleset, lower(guest_name)) WHERE guest_name IS NOT NULL;
