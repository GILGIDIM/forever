// Item "Equip:" / "Use:" / "Chance on hit:" lines, which the armory page
// leaves out of its gear data. Blizzard's public Game Data API has no Forever
// item namespace, and Classic Era's has the pre-rework versions of items Forever
// changed, so these come from Wowhead's Forever tooltips instead.
// Unofficial: if Wowhead changes its tooltip markup, tooltips go without effects.

const MOCK = process.env.BLIZZARD_MOCK === '1';
const TOOLTIP = 'https://nether.wowhead.com/forever/tooltip/item';
const EFFECT = /^(Equip|Use|Chance on hit):/;

// Item data is static, so each item is fetched once per warm instance.
const cache = new Map();

const decode = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// The effect lines from a tooltip's HTML: drop Wowhead's comment markers (some
// sit mid-line, e.g. "up to <!--rtg41-->18"), split on line breaks and block
// tags, strip the rest, keep lines that read like an effect.
export function parseEffects(html) {
  return String(html || '')
    .replace(/<!--.*?-->/gs, '')
    .split(/<br\s*\/?>|<\/?(?:table|tr|td|th|div)[^>]*>/i)
    .map((part) => decode(part.replace(/<[^>]+>/g, ''))
      .replace(/\s*\(Proc chance: [^)]*\)/, '') // Wowhead's addition, not in the game's tooltip
      .replace(/\s+/g, ' ').trim())
    .filter((line) => EFFECT.test(line));
}

// e.g. ["Equip: Increases damage and healing done by magical spells and effects by up to 18."].
// Empty on any failure: the tooltip just goes without.
export async function itemSpells(region, itemId) {
  if (MOCK || !itemId) return [];
  if (cache.has(itemId)) return cache.get(itemId);
  try {
    const res = await fetch(`${TOOLTIP}/${itemId}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ForeverWarband/1.0)' },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      console.warn(`itemSpells: item ${itemId} -> ${res.status}`);
      return [];
    }
    const effects = parseEffects((await res.json()).tooltip);
    cache.set(itemId, effects);
    return effects;
  } catch (err) {
    console.warn(`itemSpells: item ${itemId} failed: ${err.message}`);
    return [];
  }
}
