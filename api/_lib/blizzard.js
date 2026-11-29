// Blizzard profile API: lists the WoW Forever characters on the signed-in
// account (user token with the wow.profile scope).
//
// The Forever namespace is profile-forever-<region>. Blizzard hasn't
// documented it; community testing (November 2026) shows /profile/user/wow
// working there, with characters carrying a surname and no realm.
// Everything else about a character comes from the armory (armory.js).

import { armorySlug } from '../../shared/gameData.js';
import { HttpError } from './http.js';

const MOCK = process.env.BLIZZARD_MOCK === '1';
const NAMESPACE = process.env.BLIZZARD_PROFILE_NAMESPACE || 'profile-forever';
export const OAUTH_HOST = (process.env.BNET_OAUTH_HOST || 'https://oauth.battle.net').replace(/\/$/, '');

// The armory has Forever pages for these; KR's API namespace answers 403 for now.
export const ACCOUNT_REGIONS = ['eu', 'us', 'tw', 'kr'];

// Slug from the realmless character link (".../character/loki-bane?..."),
// falling back to name + surname.
function slugFor(c) {
  const m = c.character?.href?.match(/\/profile\/wow\/character\/([^/?]+)\?/);
  return m ? decodeURIComponent(m[1]).toLowerCase() : armorySlug(c.name, c.surname);
}

// [{ region, slug, name }] for one region. Empty if the account has no
// Forever characters there; throws 401 if the token has expired.
export async function accountCharacters(region, userToken) {
  if (MOCK) return mockAccount(region);
  const url = `https://${region}.api.blizzard.com/profile/user/wow?namespace=${NAMESPACE}-${region}&locale=en_GB`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${userToken}` }, signal: AbortSignal.timeout(10_000) });
  if (res.status === 401) throw new HttpError(401, 'Your Battle.net sign-in has expired. Sign in again to sync.');
  if (res.status === 403 || res.status === 404) return [];
  if (!res.ok) throw new HttpError(502, `Battle.net returned ${res.status} listing your ${region.toUpperCase()} characters.`);
  const data = await res.json();
  return (data.wow_accounts || [])
    .flatMap((a) => a.characters || [])
    .map((c) => ({ region, slug: slugFor(c), name: [c.name, c.surname].filter(Boolean).join(' ') }));
}

// --- game data (app token) ----------------------------------------------------

// Client-credentials token for the Game Data API, reused until shortly before
// it expires. Kept per warm function instance.
let appToken = null;
async function getAppToken() {
  if (appToken && appToken.expires > Date.now()) return appToken.value;
  const { BLIZZARD_CLIENT_ID: id, BLIZZARD_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) return null;
  const res = await fetch(`${OAUTH_HOST}/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    console.warn(`itemSpells: app token request -> ${res.status}`);
    return null;
  }
  const data = await res.json();
  appToken = { value: data.access_token, expires: Date.now() + Math.max(0, (data.expires_in || 0) - 300) * 1000 };
  return appToken.value;
}

// Item data is static, so each item's effects are fetched once per instance.
const itemSpellCache = new Map();

// An item's "Equip:" / "Use:" / "Chance on hit:" lines, e.g.
// ["Equip: Increases damage and healing done by magical spells and effects by up to 18."].
// The armory page leaves these out, so they come from the Game Data API
// (static-forever-<region>). Empty on any failure: the tooltip just goes without.
export async function itemSpells(region, itemId) {
  if (MOCK || !itemId) return [];
  const key = `${region}:${itemId}`;
  if (itemSpellCache.has(key)) return itemSpellCache.get(key);
  try {
    const token = await getAppToken();
    if (!token) {
      console.warn('itemSpells: no app token (check BLIZZARD_CLIENT_ID/SECRET)');
      return [];
    }
    // Forever's own namespace isn't confirmed to be public; Classic Era shares its items.
    for (const ns of ITEM_NAMESPACES) {
      const url = `https://${region}.api.blizzard.com/data/wow/item/${itemId}?namespace=${ns}-${region}&locale=en_GB`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8_000) });
      if (!res.ok) {
        console.warn(`itemSpells: ${ns}-${region} item ${itemId} -> ${res.status}`);
        continue;
      }
      const data = await res.json();
      const spells = (data.preview_item?.spells || []).map((s) => s.description).filter(Boolean);
      itemSpellCache.set(key, spells);
      return spells;
    }
    return [];
  } catch (err) {
    console.warn(`itemSpells: item ${itemId} failed: ${err.message}`);
    return [];
  }
}

const ITEM_NAMESPACES = ['static-forever', 'static-classic1x', 'static-classic'];

// --- mock data for local development (BLIZZARD_MOCK=1) ------------------------

function mockAccount(region) {
  if (region !== 'eu') return [];
  return ['loki-bane', 'griznak-stonetusk', 'lepita-moonwhisper', 'zalzi-ashveil']
    .map((slug) => ({ region, slug, name: slug }));
}
