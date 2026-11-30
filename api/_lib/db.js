import postgres from 'postgres';

// One client per warm function instance. Use the *pooled* Neon connection
// string in production (DATABASE_URL from the Vercel/Neon integration).
let sql;
export function db() {
  if (!sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    const local = /localhost|127\.0\.0\.1/.test(url);
    sql = postgres(url, {
      ssl: local ? false : 'require',
      max: local ? 5 : 1,
      prepare: false, // required for Neon's pgbouncer pooler
      idle_timeout: 20,
    });
  }
  return sql;
}

// Columns added after launch. Every statement is idempotent, so this runs
// once per warm instance before the first write instead of relying on a
// manual migration in the Neon console. Keep db/schema.sql in step.
const UPGRADES = [
  'ALTER TABLE characters ADD COLUMN IF NOT EXISTS pvp JSONB',
  // Guest warbands: a named warband tracking someone else's characters, kept
  // beside your own one per region + ruleset (guest_name null = your own).
  'ALTER TABLE pools ADD COLUMN IF NOT EXISTS guest_name TEXT',
  'ALTER TABLE pools DROP CONSTRAINT IF EXISTS pools_user_id_region_ruleset_key',
  'CREATE UNIQUE INDEX IF NOT EXISTS pools_own_idx ON pools (user_id, region, ruleset) WHERE guest_name IS NULL',
  'CREATE UNIQUE INDEX IF NOT EXISTS pools_guest_idx ON pools (user_id, region, ruleset, lower(guest_name)) WHERE guest_name IS NOT NULL',
];
let upgraded;
export function ensureSchema() {
  if (!upgraded) {
    upgraded = (async () => {
      for (const statement of UPGRADES) await db().unsafe(statement);
    })().catch((err) => { upgraded = null; throw err; });
  }
  return upgraded;
}
