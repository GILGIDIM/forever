import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CLASS_BY_ID, RACE_BY_ID, RULESET_BY_ID, REGION_BY_ID, PVP_RANKS, MAX_PVP_RANK, pvpRankName } from '../../shared/gameData.js';
import { api } from '../api.js';
import { emptySlotIcon, pvpRankIcon, professionIcon, raceScene } from '../assets.js';
import { fullName, timeAgo } from '../format.js';
import Portrait from './Portrait.jsx';

// A character as the in-game Character frame shows it: equipment around the
// model, stats beside it, and Talents / Skills / Honor tabs. Read live from
// the Forever armory each time it opens.

const LEFT = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'SHIRT', 'TABARD', 'WRIST'];
const RIGHT = ['HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2'];
const BOTTOM = ['MAIN_HAND', 'OFF_HAND', 'RANGED'];
const SLOT_NAME = {
  HEAD: 'Head', NECK: 'Neck', SHOULDER: 'Shoulder', BACK: 'Back', CHEST: 'Chest', SHIRT: 'Shirt',
  TABARD: 'Tabard', WRIST: 'Wrist', HANDS: 'Hands', WAIST: 'Waist', LEGS: 'Legs', FEET: 'Feet',
  FINGER_1: 'Finger', FINGER_2: 'Finger', TRINKET_1: 'Trinket', TRINKET_2: 'Trinket',
  MAIN_HAND: 'Main Hand', OFF_HAND: 'Off Hand', RANGED: 'Ranged',
};
const POWER = { MANA: 'Mana', RAGE: 'Rage', ENERGY: 'Energy', FOCUS: 'Focus' };
const TABS = ['Character', 'Talents', 'Skills', 'Honor'];

// --- formatting ----------------------------------------------------------------

const int = (v) => (v == null ? null : Math.round(v).toLocaleString('en-GB'));
const pct = (v) => (v == null ? null : `${v.toFixed(2)}%`);
const dec = (v) => (v == null ? null : v.toFixed(2));

function Money({ copper }) {
  const g = Math.floor(copper / 10000);
  const s = Math.floor((copper % 10000) / 100);
  const c = copper % 100;
  return (
    <span className="money">
      {g > 0 && <span className="coin gold">{g}</span>}
      {(g > 0 || s > 0) && <span className="coin silver">{s}</span>}
      <span className="coin copper">{c}</span>
    </span>
  );
}

// --- tooltip -------------------------------------------------------------------

// Positioned beside the hovered element, flipped and clamped to stay on screen.
function Tooltip({ anchor, children }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const { width, height } = el.getBoundingClientRect();
    const gap = 10;
    const vw = window.innerWidth;
    let left;
    let top = anchor.top;
    if (anchor.right + gap + width <= vw - 8) left = anchor.right + gap;          // right of it
    else if (anchor.left - gap - width >= 8) left = anchor.left - gap - width;   // left of it
    else { left = Math.max(8, Math.min(vw - width - 8, anchor.left)); top = anchor.bottom + gap; } // below
    top = Math.max(8, Math.min(window.innerHeight - height - 8, top));
    setPos({ left, top });
  }, [anchor]);
  return (
    <div ref={ref} className="wow-tooltip" role="tooltip"
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>
      {children}
    </div>
  );
}

function ItemTooltip({ item }) {
  return (
    <>
      <p className={`tt-title q-${item.quality}`}>{item.name}</p>
      {item.binding && <p>{item.binding}</p>}
      {(item.inventoryType || item.subclass) && (
        <p className="tt-split"><span>{item.inventoryType}</span><span>{item.subclass}</span></p>
      )}
      {item.weapon && (
        <>
          <p className="tt-split"><span>{item.weapon.damage}</span><span>{item.weapon.speed}</span></p>
          {item.weapon.dps && <p>{item.weapon.dps}</p>}
        </>
      )}
      {item.armor != null && <p>{item.armor} Armor</p>}
      {item.stats.filter((s) => !s.equip).map((s) => <p key={s.text}>{s.text}</p>)}
      {item.enchants.map((e) => <p key={e} className="tt-green">{e}</p>)}
      {item.durability && <p>{item.durability}</p>}
      {item.requirements.map((r) => <p key={r}>{r}</p>)}
      {item.stats.filter((s) => s.equip).map((s) => <p key={s.text} className="tt-green">Equip: {s.text}</p>)}
      {(item.spells || []).map((s) => <p key={s} className="tt-green">{s}</p>)}
      {item.sellPrice > 0 && <p className="tt-sell">Sell Price: <Money copper={item.sellPrice} /></p>}
    </>
  );
}

function TalentTooltip({ talent }) {
  return (
    <>
      <p className="tt-title">{talent.name}</p>
      <p>Rank {talent.rank}{talent.maxRank ? `/${talent.maxRank}` : ''}</p>
      {(talent.cost || talent.range) && <p className="tt-split"><span>{talent.cost}</span><span>{talent.range}</span></p>}
      {(talent.cast || talent.cooldown) && talent.cast !== 'Passive' && (
        <p className="tt-split"><span>{talent.cast}</span><span>{talent.cooldown}</span></p>
      )}
      <p className="tt-desc">{talent.description}</p>
    </>
  );
}

// --- character tab ---------------------------------------------------------------

function Slot({ slot, item, onHover }) {
  const show = (e) => item && onHover({ kind: 'item', item, anchor: e.currentTarget.getBoundingClientRect() });
  return (
    <button type="button" className={`slot ${item ? `q-${item.quality}` : 'empty'}`}
      aria-label={item ? `${SLOT_NAME[slot]}: ${item.name}` : `${SLOT_NAME[slot]}: empty`}
      onMouseEnter={show} onFocus={show} onMouseLeave={() => onHover(null)} onBlur={() => onHover(null)}>
      <img src={item?.icon || emptySlotIcon(slot)} alt="" loading="lazy" />
    </button>
  );
}

function Bar({ kind, label, value }) {
  if (value == null) return null;
  return (
    <div className={`unit-bar bar-${kind}`}>
      <span className="unit-bar-label">{label}</span>
      <span className="unit-bar-value">{int(value)}</span>
    </div>
  );
}

function StatGroup({ title, rows }) {
  const shown = rows.filter((r) => r[1] != null);
  if (!shown.length) return null;
  return (
    <section className="stat-group">
      <h4>{title}</h4>
      <dl>
        {shown.map(([label, value, buffed]) => (
          <div key={label} className="stat-row">
            <dt>{label}</dt>
            <dd className={buffed ? 'buffed' : ''}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Stats({ profile }) {
  const s = profile.stats;
  const v = (k) => s[k]?.value;
  const attr = (label, k) => [label, int(v(k)), (s[k]?.bonus || 0) > 0];
  const dmg = s.DAMAGE?.min != null ? `${int(s.DAMAGE.min)} – ${int(s.DAMAGE.max)}` : null;
  return (
    <div className="stats-panel">
      <Bar kind="health" label="Health" value={v('HEALTH')} />
      <Bar kind={profile.power.toLowerCase()} label={POWER[profile.power]} value={v(profile.power)} />
      <StatGroup title="Attributes" rows={[
        attr('Strength', 'STRENGTH'), attr('Agility', 'AGILITY'), attr('Stamina', 'STAMINA'),
        attr('Intellect', 'INTELLECT'), attr('Spirit', 'SPIRIT'),
      ]} />
      <StatGroup title="Melee" rows={[
        ['Damage', dmg], ['Speed', dec(v('ATTACKSPEED'))], ['Power', int(v('ATTACKPOWER'))],
        ['DPS', dec(v('ATTACKDPS'))], ['Critical', pct(v('CRITICALSTRIKE'))],
      ]} />
      <StatGroup title="Spell" rows={[['Bonus Damage', int(v('SPELLPOWER'))], ['Mana Regen', int(v('MANAREGEN'))]]} />
      <StatGroup title="Defense" rows={[
        ['Armor', int(v('ARMOR'))], ['Dodge', pct(v('DODGE'))], ['Parry', pct(v('PARRY'))], ['Block', pct(v('BLOCK'))],
      ]} />
    </div>
  );
}

function CharacterTab({ profile, onHover }) {
  const bySlot = Object.fromEntries(profile.gear.map((g) => [g.slot, g]));
  const bottom = BOTTOM.filter((s) => s !== 'RANGED' || profile.showRanged);
  const [modelBroken, setModelBroken] = useState(false);
  return (
    <div className="paperdoll">
      <div className="doll">
        <div className="slot-col">{LEFT.map((s) => <Slot key={s} slot={s} item={bySlot[s]} onHover={onHover} />)}</div>
        <div className="stage" style={profile.render.background ? { backgroundImage: `url("${profile.render.background}")` } : undefined}>
          {profile.render.foreground && !modelBroken && (
            <img className="model" src={profile.render.foreground} alt={`${fullName(profile)} in their current gear`}
              onError={() => setModelBroken(true)} />
          )}
          <div className="stage-vignette" />
        </div>
        <div className="slot-col">{RIGHT.map((s) => <Slot key={s} slot={s} item={bySlot[s]} onHover={onHover} />)}</div>
        <div className="slot-row">{bottom.map((s) => <Slot key={s} slot={s} item={bySlot[s]} onHover={onHover} />)}</div>
      </div>
      <Stats profile={profile} />
    </div>
  );
}

// --- other tabs -------------------------------------------------------------------

function TalentsTab({ profile, onHover }) {
  if (!profile.specs.length || profile.specs.every((t) => !t.talents.length)) {
    return <p className="tab-empty">No talents learned yet. Talent points arrive from level 10.</p>;
  }
  return (
    <div className="talent-trees">
      {profile.specs.filter((t) => t.talents.length).map((tree) => (
        <section key={tree.id || tree.name} className="talent-tree">
          <header>
            {tree.icon && <img src={tree.icon} alt="" width={36} height={36} />}
            <h4>{tree.name}</h4>
            <span className="talent-points">{tree.points} {tree.points === 1 ? 'point' : 'points'}</span>
          </header>
          <ul>
            {tree.talents.map((t) => {
              const show = (e) => onHover({ kind: 'talent', talent: t, anchor: e.currentTarget.getBoundingClientRect() });
              return (
                <li key={t.id}>
                  <button type="button" className={`talent ${t.maxRank && t.rank >= t.maxRank ? 'maxed' : ''}`}
                    aria-label={`${t.name}, rank ${t.rank}${t.maxRank ? ` of ${t.maxRank}` : ''}`}
                    onMouseEnter={show} onFocus={show} onMouseLeave={() => onHover(null)} onBlur={() => onHover(null)}>
                    <img src={t.icon} alt="" loading="lazy" />
                    <span className="talent-rank">{t.rank}</span>
                  </button>
                  <span className="talent-name">{t.name}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SkillsTab({ profile }) {
  const groups = [['Professions', 'primary'], ['Secondary Skills', 'secondary']]
    .map(([title, kind]) => [title, profile.skills.filter((s) => s.kind === kind)])
    .filter(([, list]) => list.length);
  if (!groups.length) return <p className="tab-empty">No professions learned yet.</p>;
  return (
    <div className="skills">
      {groups.map(([title, list]) => (
        <section key={title}>
          <h4 className="skill-head">{title}</h4>
          {list.map((s) => (
            <div key={s.name} className="skill-bar" role="meter" aria-valuemin={0} aria-valuemax={s.max} aria-valuenow={s.skill}
              aria-label={`${s.name} ${s.skill} of ${s.max}`}>
              <img src={s.icon || professionIcon(s.id)} alt="" width={28} height={28} />
              <div className="skill-track">
                <span className="skill-fill" style={{ width: `${Math.min(100, (s.skill / s.max) * 100)}%` }} />
                <span className="skill-name">{s.name}</span>
                <span className="skill-val">{s.skill} / {s.max}</span>
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function HonorTab({ profile }) {
  const { rank, kills } = profile.pvp;
  const faction = profile.faction === 'alliance' ? 'alliance' : 'horde';
  return (
    <div className="honor">
      <div className="honor-summary">
        <div className={`honor-emblem ${rank ? '' : 'none'}`}>
          {rank ? <img src={pvpRankIcon(faction, rank)} alt="" /> : <span aria-hidden="true">—</span>}
        </div>
        <div>
          <p className="honor-rank">{pvpRankName(faction, rank) || 'No rank yet'}</p>
          <p className="muted">{rank ? `Rank ${rank} of ${MAX_PVP_RANK}` : 'Earn honor in world PvP and battlegrounds to rank up.'}</p>
        </div>
        <div className="honor-kills">
          <span className="honor-kills-value">{int(kills)}</span>
          <span className="muted">Lifetime honorable kills</span>
        </div>
      </div>
      <ol className="rank-ladder">
        {PVP_RANKS[faction].map((name, i) => (
          <li key={name} className={i + 1 <= rank ? (i + 1 === rank ? 'current' : 'earned') : ''}>
            <img src={pvpRankIcon(faction, i + 1)} alt="" loading="lazy" />
            <span>{name}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// --- frame -------------------------------------------------------------------------

export default function ArmoryView({ character, region, ruleset, canEdit, onEdit, onClose }) {
  const ref = useRef(null);
  const [state, setState] = useState({ profile: null, error: null });
  const [tab, setTab] = useState(TABS[0]);
  const [hover, setHover] = useState(null);

  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    let live = true;
    api.armory(character.id)
      .then((d) => live && setState({ profile: d.profile, error: null }))
      .catch((e) => live && setState({ profile: null, error: e }));
    return () => { live = false; };
  }, [character.id]);

  const { profile, error } = state;
  const c = profile || character;
  const cls = CLASS_BY_ID[c.class];
  const raceName = profile?.raceName || RACE_BY_ID[c.race]?.name;
  const faction = c.faction === 'alliance' ? 'alliance' : 'horde';
  const pvp = profile?.pvp || character.pvp;
  const rankName = pvp && pvpRankName(faction, pvp.rank);
  const switchTab = (t) => { setHover(null); setTab(t); };

  return (
    <dialog ref={ref} className="armory frame" onClose={onClose} aria-labelledby="armory-title"
      onClick={(e) => {
        // A click on the backdrop lands on the dialog itself, outside its box.
        if (e.target !== ref.current) return;
        const r = ref.current.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) ref.current.close();
      }}
      style={{ '--class': cls?.color, '--scene': `url("${raceScene(c.race)}")` }}>
      <header className="armory-head">
        <Portrait race={c.race} gender={c.gender} classId={c.class} faction={c.faction} size={64} />
        <div className="armory-title">
          <h2 id="armory-title"><span className="forename">{c.forename}</span> <span className="surname">{c.surname}</span></h2>
          <p>
            <span className="lvl"><span className="sr-only">Level </span>{c.level}</span> <span>{raceName}</span> <span className="class-name">{cls?.name}</span>
          </p>
          <p className="muted small">
            {REGION_BY_ID[region]?.name} {RULESET_BY_ID[ruleset]?.name}
            {profile?.updatedAt ? `, armory updated ${timeAgo(profile.updatedAt)}` : ''}
          </p>
        </div>
        {rankName && (
          <div className="armory-rank" title={`Rank ${pvp.rank}`}>
            <img src={pvpRankIcon(faction, pvp.rank)} alt="" width={32} height={32} />
            <span>{rankName}</span>
          </div>
        )}
        <button type="button" className="close-x" onClick={() => ref.current.close()} aria-label="Close">✕</button>
      </header>

      <div className="armory-body" onScroll={() => setHover(null)}>
        {error ? (
          <div className="tab-empty">
            <p>{error.message}</p>
            {canEdit && <button type="button" className="btn" onClick={onEdit}>Edit details instead</button>}
          </div>
        ) : !profile ? (
          <div className="armory-loading" role="status">
            <span className="rune" aria-hidden="true" />
            <p>Consulting the armory…</p>
          </div>
        ) : (
          <div role="tabpanel" aria-label={tab}>
            {tab === 'Character' && <CharacterTab profile={profile} onHover={setHover} />}
            {tab === 'Talents' && <TalentsTab profile={profile} onHover={setHover} />}
            {tab === 'Skills' && <SkillsTab profile={profile} />}
            {tab === 'Honor' && <HonorTab profile={profile} />}
          </div>
        )}
      </div>

      <footer className="armory-foot">
        <div className="frame-tabs" role="tablist" aria-label="Character frame">
          {TABS.map((t) => (
            <button type="button" key={t} role="tab" aria-selected={tab === t} className={`frame-tab ${tab === t ? 'on' : ''}`}
              disabled={!profile} onClick={() => switchTab(t)}>{t}</button>
          ))}
        </div>
        <span className="spacer" />
        {profile?.armoryUrl && (
          <a className="btn ghost small" href={profile.armoryUrl} target="_blank" rel="noreferrer">Open on the armory ↗</a>
        )}
        {canEdit && <button type="button" className="btn small" onClick={onEdit}>Edit details</button>}
        <button type="button" className="btn ghost small armory-close-foot" onClick={() => ref.current.close()}>Close</button>
      </footer>

      {hover && (
        <Tooltip anchor={hover.anchor}>
          {hover.kind === 'item' ? <ItemTooltip item={hover.item} /> : <TalentTooltip talent={hover.talent} />}
        </Tooltip>
      )}
    </dialog>
  );
}
