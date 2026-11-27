import React, { useState } from 'react';
import { PROFESSIONS, CLASS_BY_ID, RACE_BY_ID, LEVEL_CAP, PROFESSION_CAP, pvpRankName } from '../../shared/gameData.js';
import { skillRag, levelRag } from '../format.js';
import { pvpRankIcon } from '../assets.js';
import Portrait from './Portrait.jsx';
import ProfIcon from './ProfIcon.jsx';

const PRIMARY = PROFESSIONS.filter((p) => p.kind === 'primary');
const SECONDARY = PROFESSIONS.filter((p) => p.kind === 'secondary');

function SkillCell({ value, prof, divider }) {
  const learned = value != null;
  return (
    <td className={`skill ${divider ? 'divider' : ''}`}
      aria-label={learned ? `${prof.name} ${value}` : `${prof.name} not learned`}>
      {learned ? (
        <span className={`skill-pip ${skillRag(value)}`} style={{ '--fill': `${(value / PROFESSION_CAP) * 100}%` }}>{value}</span>
      ) : <span className="skill-none" aria-hidden="true">·</span>}
    </td>
  );
}

function HonorCell({ c }) {
  if (!c.pvp) return <td className="col-honor"><span className="skill-none" aria-label="Not synced from the armory">·</span></td>;
  const name = pvpRankName(c.faction, c.pvp.rank);
  return (
    <td className="col-honor">
      <span className="honor-cell">
        {name ? <img src={pvpRankIcon(c.faction, c.pvp.rank)} alt="" width={26} height={26} /> : <span className="rank-none" aria-hidden="true" />}
        <span className="honor-text">
          <span className={name ? 'rank-name' : 'muted'}>{name || 'No rank'}</span>
          <span className="hk">{c.pvp.kills.toLocaleString('en-GB')} HK</span>
        </span>
      </span>
    </td>
  );
}

export default function CharacterTable({ characters, canEdit, selectedId, onOpen, onMove }) {
  const [dragIndex, setDragIndex] = useState(null);
  const [overIndex, setOverIndex] = useState(null);

  const counts = Object.fromEntries(PROFESSIONS.map((p) => [
    p.id, characters.filter((c) => c.professions[p.id] != null).length,
  ]));

  const endDrag = () => { setDragIndex(null); setOverIndex(null); };
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

  return (
    <div className="table-wrap">
      <table className="pool-table">
        <thead>
          <tr>
            {canEdit && <th className="col-move"><span className="sr-only">Order</span></th>}
            <th className="col-who" scope="col">Character</th>
            <th className="col-level" scope="col">Level</th>
            <th className="col-honor" scope="col">Honor</th>
            {[...PRIMARY, ...SECONDARY].map((p, i) => (
              <th key={p.id} scope="col" className={`col-prof ${i === PRIMARY.length ? 'divider' : ''} ${p.kind}`}>
                <span className="prof-count" title={`${counts[p.id]} with ${p.name}`}>{counts[p.id]}</span>
                <ProfIcon id={p.id} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {characters.map((c, i) => {
            const cls = CLASS_BY_ID[c.class];
            const learned = PROFESSIONS.filter((p) => c.professions[p.id] != null);
            const dropClass = i === overIndex && dragIndex !== null && i !== dragIndex ? (i > dragIndex ? 'drop-below' : 'drop-above') : '';
            return (
              <tr key={c.id}
                className={`card-row ${c.id === selectedId ? 'selected' : ''} ${i === dragIndex ? 'dragging' : ''} ${dropClass}`}
                draggable={canEdit}
                onClick={() => onOpen(c)}
                onDragStart={(e) => { setDragIndex(i); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { if (dragIndex !== null) { e.preventDefault(); setOverIndex(i); } }}
                onDrop={(e) => { e.preventDefault(); if (dragIndex !== null && dragIndex !== i) onMove(dragIndex, i); endDrag(); }}
                onDragEnd={endDrag}
                style={{ '--class': cls?.color }}>
                {canEdit && (
                  <td className="col-move" onClick={(e) => e.stopPropagation()}>
                    <span className="grip" aria-hidden="true">⋮⋮</span>
                    <span className="move-buttons">
                      <button type="button" className="icon-btn" onClick={stop(() => onMove(i, i - 1))} disabled={i === 0}
                        aria-label={`Move ${c.forename} up`}>▲</button>
                      <button type="button" className="icon-btn" onClick={stop(() => onMove(i, i + 1))} disabled={i === characters.length - 1}
                        aria-label={`Move ${c.forename} down`}>▼</button>
                    </span>
                  </td>
                )}
                <th scope="row" className="col-who">
                  <div className="who">
                    <Portrait race={c.race} gender={c.gender} classId={c.class} faction={c.faction} level={c.level} />
                    <div className="who-text">
                      <button type="button" className="name-btn" onClick={stop(() => onOpen(c))}
                        aria-current={c.id === selectedId ? 'true' : undefined}>
                        <span className="forename">{c.forename}</span>{c.surname && <span className="surname"> {c.surname}</span>}
                      </button>
                      <span className="who-meta">
                        <span className="lvl">Level {c.level}</span>
                        <span>{RACE_BY_ID[c.race]?.name}</span>
                        <span className="class-name">{cls?.name}</span>
                      </span>
                      {learned.length > 0 && (
                        <span className="prof-chips">
                          {learned.map((p) => (
                            <span key={p.id} className={`chip ${skillRag(c.professions[p.id])}`}>
                              <ProfIcon id={p.id} size={18} /> {c.professions[p.id]}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                </th>
                <td className="col-level">
                  <div className={`xp-bar ${levelRag(c.level)}`} role="meter" aria-valuemin={1} aria-valuemax={LEVEL_CAP}
                    aria-valuenow={c.level} aria-label={`Level ${c.level} of ${LEVEL_CAP}`}>
                    <span className="xp-fill" style={{ width: `${(c.level / LEVEL_CAP) * 100}%` }} />
                    <span className="xp-text">{c.level}</span>
                  </div>
                </td>
                <HonorCell c={c} />
                {[...PRIMARY, ...SECONDARY].map((p, j) => (
                  <SkillCell key={p.id} prof={p} value={c.professions[p.id]} divider={j === PRIMARY.length} />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
