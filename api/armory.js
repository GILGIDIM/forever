import { handler, send, getQuery, HttpError } from './_lib/http.js';
import { currentUser } from './_lib/session.js';
import { db } from './_lib/db.js';
import { armoryProfile } from './_lib/armory.js';

// The armory view of one saved character: gear, stats, talents, skills and
// the rendered model, read live from the Forever armory. Anyone who can see
// the character's warband can see this.
export default handler(['GET'], async (req, res) => {
  const id = String(getQuery(req).character || '');
  if (!id) throw new HttpError(400, 'Which character?');
  const sql = db();
  const [row] = await sql`
    SELECT c.api_name, p.region, p.user_id, p.is_public
    FROM characters c JOIN pools p ON p.id = c.pool_id WHERE c.id = ${id}`;
  const viewer = await currentUser(req);
  if (!row || (!row.is_public && viewer?.id !== row.user_id)) throw new HttpError(404, 'Character not found.');
  if (!row.api_name) throw new HttpError(404, "This character isn't linked to the armory.");

  const profile = await armoryProfile(row.region, row.api_name).catch(() => null);
  if (!profile) throw new HttpError(502, "The armory didn't answer for this character. Try again in a moment.");
  send(res, 200, { profile });
});
