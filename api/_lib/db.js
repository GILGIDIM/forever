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
