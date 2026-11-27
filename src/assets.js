import { RACE_BY_ID, PROFESSION_BY_ID } from '../shared/gameData.js';

// In-game icons served from Wowhead's icon CDN. Swap ICON_BASE to self-host
// (drop files into /public/icons and set ICON_BASE = '/icons').
const ICON_BASE = 'https://wow.zamimg.com/images/wow/icons';
const RENDER_BASE = 'https://render.worldofwarcraft.com/profile-backgrounds/v2';

// Blizzard key art, used wherever no character is selected.
export const DEFAULT_SCENE = 'https://blz-contentstack-images.akamaized.net/v3/assets/blt9c12f249ac15c7ec/blt491397daad992c6d/6aa09e0ec751e10dc30c50e0/Soak_in_Breathtaking_Expanses.jpg';

// The armory's per-race scene (the same sets the character select screen uses).
const SCENE_KEY = { nightelf: 'night_elf' };

export function raceIcon(race, gender) {
  const key = RACE_BY_ID[race]?.iconKey;
  return key && gender ? `${ICON_BASE}/large/race_${key}_${gender}.jpg` : null;
}

export function raceScene(race) {
  if (!RACE_BY_ID[race]) return null;
  return `${RENDER_BASE}/armory_bg_race_${SCENE_KEY[race] || race}.jpg`;
}

export function professionIcon(id) {
  const icon = PROFESSION_BY_ID[id]?.icon;
  return icon ? `${ICON_BASE}/medium/${icon}.jpg` : null;
}

// Honor rank insignia, 1-14.
export function pvpRankIcon(faction, rank) {
  if (!rank) return null;
  return `${ICON_BASE}/medium/achievement_pvp_${faction === 'alliance' ? 'a' : 'h'}_${String(rank).padStart(2, '0')}.jpg`;
}

// The faint outline the character pane shows in an empty equipment slot.
const EMPTY_SLOT = {
  HEAD: 'head', NECK: 'neck', SHOULDER: 'shoulder', BACK: 'chest', CHEST: 'chest', SHIRT: 'shirt',
  TABARD: 'tabard', WRIST: 'wrists', HANDS: 'hands', WAIST: 'waist', LEGS: 'legs', FEET: 'feet',
  FINGER_1: 'finger', FINGER_2: 'finger', TRINKET_1: 'trinket', TRINKET_2: 'trinket',
  MAIN_HAND: 'mainhand', OFF_HAND: 'offhand', RANGED: 'ranged',
};
export const emptySlotIcon = (slot) => `${ICON_BASE}/large/inventoryslot_${EMPTY_SLOT[slot] || 'chest'}.jpg`;
