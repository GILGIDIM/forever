import { handler, send, readJson, HttpError } from '../_lib/http.js';
import { requireUser } from '../_lib/session.js';
import { db, ensureSchema } from '../_lib/db.js';
import { listWarbands, loadPool, cleanGuestName } from '../_lib/pools.js';
import { REGION_BY_ID, RULESET_BY_ID } from '../../shared/gameData.js';

const strip = ({ ownerId, ...rest }) => rest;

// GET: every warband you own, with characters.
// POST { region, ruleset }: your own warband there (created if missing).
// POST { region, ruleset, guestName }: a new guest warband beside it.
export default handler(['GET', 'POST'], async (req, res) => {
  const user = await requireUser(req);

  if (req.method === 'POST') {
    const { region, ruleset, guestName } = await readJson(req);
    if (!REGION_BY_ID[region] || !RULESET_BY_ID[ruleset]) {
      throw new HttpError(400, 'Choose a region and a ruleset.');
    }
    await ensureSchema();
    const sql = db();
    let row;
    if (guestName == null) {
      [row] = await sql`
        INSERT INTO pools (user_id, region, ruleset) VALUES (${user.id}, ${region}, ${ruleset})
        ON CONFLICT (user_id, region, ruleset) WHERE guest_name IS NULL
        DO UPDATE SET region = EXCLUDED.region
        RETURNING *`;
    } else {
      const name = cleanGuestName(guestName);
      [row] = await sql`
        INSERT INTO pools (user_id, region, ruleset, guest_name) VALUES (${user.id}, ${region}, ${ruleset}, ${name})
        ON CONFLICT DO NOTHING
        RETURNING *`;
      if (!row) throw new HttpError(409, `You already have a guest warband called ${name} here.`);
    }
    return send(res, 201, strip(await loadPool(row.id, user)));
  }

  send(res, 200, { warbands: await listWarbands(user.id, true) });
});
