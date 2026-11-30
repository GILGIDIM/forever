import { handler, send, getQuery, HttpError } from '../_lib/http.js';
import { currentUser } from '../_lib/session.js';
import { db } from '../_lib/db.js';
import { listWarbands } from '../_lib/pools.js';

// Someone's public warbands (their own and their guests'), with characters,
// for the read-only share page /u/<handle>.
export default handler(['GET'], async (req, res) => {
  const handle = String(getQuery(req).handle || '').toLowerCase();
  const sql = db();
  const [owner] = await sql`SELECT id, battletag, handle FROM users WHERE handle = ${handle}`;
  if (!owner) throw new HttpError(404, 'No one with that link has a warband yet.');
  const viewer = await currentUser(req);
  const isOwner = viewer?.id === owner.id;
  send(res, 200, {
    owner: { battletag: owner.battletag, handle: owner.handle },
    isOwner,
    warbands: await listWarbands(owner.id, isOwner),
  });
});
