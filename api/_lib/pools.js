import { db, ensureSchema } from './db.js';
import { HttpError } from './http.js';

export function toCharacter(row) {
  return {
    id: row.id,
    forename: row.forename,
    surname: row.surname,
    faction: row.faction,
    race: row.race,
    class: row.class,
    gender: row.gender,
    level: row.level,
    professions: row.professions || {},
    armorySlug: row.api_name,
    pvp: row.pvp || null,
    syncedAt: row.synced_at,
  };
}

export function toPool(row) {
  return {
    id: row.id,
    region: row.region,
    ruleset: row.ruleset,
    isPublic: row.is_public,
    guestName: row.guest_name ?? null, // null = the owner's own warband
    updatedAt: row.updated_at,
  };
}

export const MAX_GUEST_NAME_LENGTH = 24;

// A guest warband's name ("Trigg"): trimmed, single-spaced, 1-24 characters.
export function cleanGuestName(value) {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!name) throw new HttpError(400, 'Give the guest warband a name.');
  if (name.length > MAX_GUEST_NAME_LENGTH) throw new HttpError(400, `Keep the name to ${MAX_GUEST_NAME_LENGTH} characters.`);
  if (/[<>{}\\]/.test(name)) throw new HttpError(400, 'Use letters, numbers and spaces in the name.');
  return name;
}

// Every warband of one owner with its characters, in one round trip, so the
// browser can switch tabs without fetching. Non-owners only get public ones.
export async function listWarbands(ownerId, isOwner) {
  await ensureSchema();
  const sql = db();
  const [owner] = await sql`SELECT battletag, handle FROM users WHERE id = ${ownerId}`;
  const rows = await sql`
    SELECT * FROM pools WHERE user_id = ${ownerId} AND (is_public OR ${isOwner})
    ORDER BY created_at, id`;
  const chars = rows.length
    ? await sql`SELECT * FROM characters WHERE pool_id IN ${sql(rows.map((r) => r.id))} ORDER BY position`
    : [];
  return rows.map((r) => ({
    pool: { ...toPool(r), owner: { battletag: owner.battletag, handle: owner.handle } },
    characters: chars.filter((c) => c.pool_id === r.id).map(toCharacter),
    canEdit: isOwner,
  }));
}

// Loads a pool the viewer may see. Owners see everything; anyone else only
// sees public pools, read-only.
export async function loadPool(id, viewer) {
  const sql = db();
  const poolId = Number(id);
  if (!Number.isInteger(poolId)) throw new HttpError(404, 'Warband not found.');
  const [row] = await sql`
    SELECT p.*, u.battletag, u.handle FROM pools p JOIN users u ON u.id = p.user_id
    WHERE p.id = ${poolId}`;
  const isOwner = Boolean(viewer && row && viewer.id === row.user_id);
  if (!row || (!row.is_public && !isOwner)) throw new HttpError(404, 'Warband not found.');
  const chars = await sql`SELECT * FROM characters WHERE pool_id = ${poolId} ORDER BY position`;
  return {
    pool: { ...toPool(row), owner: { battletag: row.battletag, handle: row.handle } },
    characters: chars.map(toCharacter),
    canEdit: isOwner,
    ownerId: row.user_id,
  };
}

export async function requireOwnedPool(id, user) {
  const data = await loadPool(id, user);
  if (!data.canEdit) throw new HttpError(403, 'Only the owner can change this warband.');
  return data;
}

// Replaces the pool's characters with the given (already validated) list,
// in order. Runs in one transaction so a failed save changes nothing.
export async function saveCharacters(poolId, characters) {
  await ensureSchema();
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`DELETE FROM characters WHERE pool_id = ${poolId}`;
    for (const [position, c] of characters.entries()) {
      await tx`
        INSERT INTO characters
          (id, pool_id, position, forename, surname, faction, race, class, gender, level,
           professions, api_name, pvp, synced_at)
        VALUES
          (${c.id}, ${poolId}, ${position}, ${c.forename}, ${c.surname}, ${c.faction}, ${c.race},
           ${c.class}, ${c.gender}, ${c.level}, ${tx.json(c.professions)}, ${c.armorySlug},
           ${c.pvp ? tx.json(c.pvp) : null}, ${c.syncedAt})`;
    }
    await tx`UPDATE pools SET updated_at = now() WHERE id = ${poolId}`;
  });
}
