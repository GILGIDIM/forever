// Reads the public WoW Forever armory (worldofwarcraft.blizzard.com/forever).
// The official API lists an account's characters but its per-character
// routes aren't working yet, so ruleset, level, professions, PvP, gear and
// stats come from the JSON each armory page embeds for its own front end.
// Unofficial: if Blizzard reshapes those pages, this is the only file to fix.

import {
  classIdFromName, raceIdFromName, professionIdFromName, rulesetIdFromSlug,
  PROFESSION_CAP, LEVEL_CAP, MAX_PVP_RANK,
} from '../../shared/gameData.js';
import { TALENT_MAX_RANK } from '../../shared/talentRanks.js';
import { itemSpells } from './blizzard.js';

const MOCK = process.env.BLIZZARD_MOCK === '1';
const SITE = 'https://worldofwarcraft.blizzard.com/en-gb/forever';

async function fetchPage(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ForeverWarband/1.0; +https://forever.gilgidim.dev)' },
    signal: AbortSignal.timeout(10_000),
  });
  // Unknown characters come back as 500, not 404, so any failure is "not found".
  return res.ok ? res.text() : null;
}

function embeddedJson(html, re) {
  const m = html?.match(re);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
}

function parseProfessions(profs) {
  const out = {};
  for (const p of [...(profs?.primaries || []), ...(profs?.secondaries || [])]) {
    const id = professionIdFromName(p.name);
    const skill = p.tiers?.[0]?.skillPoints;
    if (id && Number.isInteger(skill)) out[id] = Math.max(0, Math.min(PROFESSION_CAP, skill));
  }
  return out;
}

// { rank, kills }: honor rank 0-14 (0 = none) and lifetime honorable kills.
function parsePvp(pvp) {
  const int = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  return { rank: Math.min(MAX_PVP_RANK, int(pvp?.rank?.value)), kills: int(pvp?.honorableKills?.value) };
}

// Armory character (page or search result) -> our character fields.
function normalise(c) {
  return {
    slug: c.slug,
    region: c.region,
    forename: c.name,
    surname: c.surname || '',
    faction: c.faction?.slug || null,
    race: raceIdFromName(c.race?.name),
    class: classIdFromName(c.class?.name),
    gender: c.gender?.slug || null,
    level: Math.max(1, Math.min(LEVEL_CAP, c.level || 1)),
    ruleset: rulesetIdFromSlug(c.ruleset?.slug),
    rulesetName: c.ruleset?.name || null,
  };
}

// The raw character object a profile page embeds. null if the armory doesn't know it.
async function profilePage(region, slug) {
  const html = await fetchPage(`${SITE}/${region}/armory/character/${encodeURIComponent(slug)}`);
  const state = embeddedJson(html, /var characterProfileInitialState = (\{.*?\});\s*<\/script>/s);
  const c = state?.character;
  return c?.slug ? c : null;
}

// Full character, including professions and PvP. null if the armory doesn't know it.
export async function armoryCharacter(region, slug) {
  if (MOCK) return mockCharacter(region, slug);
  const c = await profilePage(region, slug);
  if (!c) return null;
  return { ...normalise(c), professions: parseProfessions(c.professions), pvp: parsePvp(c.pvp) };
}

// Name search. Results have no professions; look one up for the full record.
export async function armorySearch(region, query) {
  if (MOCK) return [mockCharacter(region, `${query.toLowerCase()}-mock`)];
  const html = await fetchPage(`${SITE}/${region}/armory?q=${encodeURIComponent(query)}`);
  const model = embeddedJson(html, /<script id="model">model = (\{.*?\});?\s*<\/script>/s);
  const chars = model?.categories?.find((x) => x.enum === 'CHARACTER')?.results || [];
  return chars.map(normalise);
}

// --- full profile for the armory view -----------------------------------------

const POWER_TYPES = ['MANA', 'RAGE', 'ENERGY', 'FOCUS'];
const iconOf = (media) => media?.content?.assets?.find((a) => a.key === 'icon')?.value || null;
const text = (x) => x?.display_string || null;

function parseItem(g) {
  return {
    slot: g.slot.type,
    itemId: g.item?.id ?? g.id,
    name: g.name,
    quality: String(g.quality?.type || 'COMMON').toLowerCase(),
    icon: iconOf(g.media),
    binding: g.binding?.name || null,
    inventoryType: g.inventory_type?.name || null,
    subclass: g.is_subclass_hidden ? null : g.item_subclass?.name || null,
    armor: g.armor?.value ?? null,
    weapon: g.weapon ? {
      damage: text(g.weapon.damage),
      speed: text(g.weapon.attack_speed),
      dps: text(g.weapon.dps),
    } : null,
    stats: (g.stats || []).filter((x) => !x.is_negated).map((x) => ({
      text: x.display?.display_string || `+${x.value} ${x.type?.name}`,
      equip: Boolean(x.is_equip_bonus),
    })),
    enchants: (g.enchantments || []).map((e) => String(e.display_string || '').replace(/^Enchanted:\s*/, '')).filter(Boolean),
    durability: text(g.durability),
    requirements: [text(g.requirements?.level), text(g.requirements?.playable_classes)].filter(Boolean),
    sellPrice: g.sell_price?.value ?? null,
  };
}

// Every stat the page reports, keyed by enum: { value, percent } or
// { min, max }, plus bonus for attributes so the view can colour buffs.
function parseStats(stats) {
  const out = {};
  const all = [
    ...(stats?.overview || []),
    ...(stats?.groups || []).flatMap((g) => g.stats || []),
    ...(stats?.basic?.primary || []),
    ...(stats?.basic?.secondary || []),
  ];
  for (const s of all) {
    if (!s?.enum || out[s.enum]) continue;
    const v = s.value || {};
    const entry = v.type === 'RANGE'
      ? { min: v.min?.value ?? null, max: v.max?.value ?? null }
      : { value: v.value ?? null, percent: v.type === 'PERCENTAGE' };
    if (s.details?.type === 'ENHANCED') entry.bonus = s.details.bonus?.value ?? 0;
    out[s.enum] = entry;
  }
  return out;
}

function parseSpecs(specs) {
  return (specs || []).map((t) => ({
    id: t.id,
    name: t.name,
    icon: t.icon?.url || null,
    points: t.spentPoints || 0,
    active: Boolean(t.active),
    talents: (t.talents || []).map((x) => ({
      id: x.id, name: x.name, icon: x.icon?.url || null, rank: x.rank || 1, maxRank: TALENT_MAX_RANK[x.id] || null,
      description: x.description || '', cast: x.cast || null, cost: x.cost || null,
      range: x.range || null, cooldown: x.cooldown || null,
    })),
  }));
}

function parseSkills(profs) {
  const list = (arr, kind) => (arr || []).map((p) => ({
    id: professionIdFromName(p.name),
    name: p.name,
    kind,
    icon: p.icon?.url || null,
    skill: p.tiers?.[0]?.skillPoints ?? 0,
    max: p.tiers?.[0]?.maxSkillPoints ?? PROFESSION_CAP,
  }));
  return [...list(profs?.primaries, 'primary'), ...list(profs?.secondaries, 'secondary')];
}

// The page's gear has no equip/use effects; add them from the Game Data API.
function withItemSpells(region, gear) {
  return mapLimit(gear, 6, async (item) => ({ ...item, spells: await itemSpells(region, item.itemId) }));
}

// Everything the armory page shows, trimmed to what the armory view renders.
export async function armoryProfile(region, slug) {
  if (MOCK) return mockProfile(region, slug);
  const c = await profilePage(region, slug);
  if (!c) return null;
  const power = (c.stats?.basic?.primary || []).map((s) => s.enum).find((e) => POWER_TYPES.includes(e)) || 'MANA';
  return {
    ...normalise(c),
    raceName: c.race?.name || null,
    className: c.class?.name || null,
    updatedAt: c.lastUpdatedTimestamp?.iso8601 || null,
    armoryUrl: `${SITE}/${region}/armory/character/${encodeURIComponent(c.slug)}/`,
    render: {
      background: c.render?.background?.url || c.render?.staticFallback?.url || null,
      foreground: c.render?.foreground?.url || c.media?.['main-raw']?.url || c.render?.foregroundFallback?.url || null,
    },
    pvp: parsePvp(c.pvp),
    gear: await withItemSpells(region, Object.values(c.gear || {}).filter((g) => g?.slot?.type).map(parseItem)),
    showRanged: c.showRangedSlot !== false,
    power,
    stats: parseStats(c.stats),
    specs: parseSpecs(c.specs),
    skills: parseSkills(c.professions),
  };
}

// Runs fn over items, at most `limit` at a time, so a big account doesn't
// fire dozens of armory requests at once.
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// --- mock data for local development (BLIZZARD_MOCK=1) ------------------------

function mockCharacter(region, slug) {
  const [name, surname = ''] = slug.split('-');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const seed = [...slug].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const rppvp = slug.startsWith('zalzi'); // one mock character on another ruleset
  return {
    slug, region, forename: cap(name), surname: cap(surname),
    faction: 'horde', race: 'troll', class: ['mage', 'rogue', 'priest'][seed % 3], gender: seed % 2 ? 'female' : 'male',
    level: 1 + (seed % LEVEL_CAP),
    ruleset: rppvp ? 'rppvp' : 'pvp', rulesetName: rppvp ? 'Roleplay PvP' : 'PvP',
    professions: { tailoring: seed % 76, cooking: (seed * 7) % 76, firstaid: (seed * 3) % 76 },
    pvp: { rank: seed % 6, kills: (seed * 13) % 900 },
  };
}

function mockProfile(region, slug) {
  const c = mockCharacter(region, slug);
  return {
    ...c, raceName: 'Troll', className: c.class, updatedAt: new Date().toISOString(),
    armoryUrl: `${SITE}/${region}/armory/character/${slug}/`,
    render: { background: 'https://render.worldofwarcraft.com/profile-backgrounds/v2/armory_bg_race_troll.jpg', foreground: null },
    gear: [{
      slot: 'MAIN_HAND', itemId: 6505, name: 'Crescent Staff', quality: 'rare',
      icon: 'https://render.worldofwarcraft.com/forever-eu/icons/56/135141.jpg',
      binding: 'Binds when picked up', inventoryType: 'Two-Hand', subclass: 'Staff', armor: null,
      weapon: { damage: '35 - 53 Damage', speed: 'Speed 2.90', dps: '(15.2 damage per second)' },
      stats: [{ text: '+7 Intellect', equip: false }], enchants: ['Intellect +5'],
      durability: 'Durability 81 / 90', requirements: [], sellPrice: 3604,
      spells: ['Equip: Increases damage and healing done by magical spells and effects by up to 18.'],
    }],
    showRanged: true,
    power: 'MANA',
    stats: { HEALTH: { value: 1022 }, MANA: { value: 1776 }, STRENGTH: { value: 23, bonus: 0 }, INTELLECT: { value: 100, bonus: 42 } },
    specs: [],
    skills: [{ id: 'tailoring', name: 'Tailoring', kind: 'primary', icon: null, skill: c.professions.tailoring, max: 75 }],
  };
}
