import React, { useCallback, useEffect, useState } from 'react';
import { MAX_CHARACTERS_PER_POOL } from '../../shared/gameData.js';
import { api } from '../api.js';
import { newId, timeAgo, poolLabel } from '../format.js';
import CharacterTable from './CharacterTable.jsx';
import CharacterEditor, { blankCharacter } from './CharacterEditor.jsx';
import ArmoryView from './ArmoryView.jsx';
import { useScene } from './Scene.jsx';
import { raceScene } from '../assets.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// onSync is only passed on your own warbands page; it syncs every warband.
export default function PoolView({ poolId, onSync, syncing }) {
  const [data, setData] = useState(null);       // last saved server state
  const [chars, setChars] = useState([]);       // working copy
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);   // { tone, text, details }
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // { character, isNew }
  const [viewing, setViewing] = useState(null); // character open in the armory view
  const [selectedId, setSelectedId] = useState(null);

  // The backdrop shows the selected character's homeland (the main by default).
  const selected = chars.find((c) => c.id === selectedId) || chars[0];
  useScene(raceScene(selected?.race));

  // Clicking anywhere outside a character row clears the selection glow
  // (only while no dialog is open, so closing one keeps the glow).
  useEffect(() => {
    if (selectedId == null || viewing || editing) return undefined;
    const clear = (e) => { if (!e.target.closest?.('.card-row')) setSelectedId(null); };
    document.addEventListener('click', clear);
    return () => document.removeEventListener('click', clear);
  }, [selectedId, viewing, editing]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const d = await api.pool(poolId);
      setData(d);
      setChars(d.characters);
    } catch (e) { setError(e); }
  }, [poolId]);

  useEffect(() => { setData(null); load(); }, [load]);

  const dirty = data ? !same(chars, data.characters) : false;

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (error) return <div className="notice"><p>{error.message}</p></div>;
  if (!data) return <p className="hint pad">Loading characters…</p>;

  const { pool, canEdit } = data;

  // Saved, armory-linked characters open the armory view; anyone else opens
  // the editor (owners) or is just selected (viewers).
  const open = (c) => {
    setSelectedId(c.id);
    const saved = data.characters.find((x) => x.id === c.id);
    if (c.armorySlug && saved?.armorySlug === c.armorySlug) setViewing(c);
    else if (canEdit) setEditing({ character: c, isNew: false });
  };

  const move = (from, to) => {
    if (to < 0 || to >= chars.length) return;
    const next = [...chars];
    const [c] = next.splice(from, 1);
    next.splice(to, 0, c);
    setChars(next);
  };

  const applyEdit = (c) => {
    setChars((prev) => (prev.some((x) => x.id === c.id) ? prev.map((x) => (x.id === c.id ? c : x)) : [...prev, c]));
    setEditing(null);
  };

  const remove = (id) => { setChars((prev) => prev.filter((c) => c.id !== id)); setEditing(null); };

  const save = async () => {
    setBusy(true); setStatus(null);
    try {
      const d = await api.savePool(pool.id, chars);
      setData(d); setChars(d.characters);
      setStatus({ tone: 'ok', text: 'Saved.' });
    } catch (e) {
      setStatus({ tone: 'error', text: e.message, details: e.details });
    } finally { setBusy(false); }
  };

  const toggleVisibility = async () => {
    setBusy(true);
    try {
      const d = await api.setVisibility(pool.id, !pool.isPublic);
      setData((prev) => ({ ...prev, pool: d.pool }));
    } catch (e) { setStatus({ tone: 'error', text: e.message }); } finally { setBusy(false); }
  };

  const shareUrl = `${window.location.origin}/u/${pool.owner.handle}`;
  const copyShare = async () => {
    try { await navigator.clipboard.writeText(shareUrl); setStatus({ tone: 'ok', text: 'Share link copied.' }); }
    catch { setStatus({ tone: 'info', text: shareUrl }); }
  };

  const lastSynced = chars.map((c) => c.syncedAt).filter(Boolean).sort().pop();

  return (
    <section className="pool" aria-label={`${poolLabel(pool)} characters`}>
      <div className="toolbar">
        <div className="toolbar-title">
          <h1>{canEdit ? 'Your characters' : `${pool.owner.battletag.split('#')[0]}'s characters`}</h1>
          <p className="muted">
            {poolLabel(pool)}, {chars.length} {chars.length === 1 ? 'character' : 'characters'}
            {lastSynced ? `, synced ${timeAgo(lastSynced)}` : ''}
            {!canEdit ? ', view only' : ''}
          </p>
        </div>
        {canEdit && (
          <div className="toolbar-actions">
            <button type="button" className="btn" disabled={chars.length >= MAX_CHARACTERS_PER_POOL}
              onClick={() => setEditing({ character: blankCharacter(newId(), chars[0]?.faction), isNew: true })}>
              Add character
            </button>
            {onSync && (
              <button type="button" className="btn" onClick={onSync} disabled={busy || dirty || syncing}
                title={dirty ? 'Save your changes first' : 'Add your Battle.net characters and refresh levels and professions from the armory'}>
                {syncing ? 'Syncing…' : 'Sync with Battle.net'}
              </button>
            )}
            <button type="button" className={`btn primary ${dirty ? 'pulse' : ''}`} onClick={save} disabled={!dirty || busy}>
              {dirty ? 'Save changes' : 'Saved'}
            </button>
          </div>
        )}
      </div>

      {status && (
        <div className={`status status-${status.tone}`} role={status.tone === 'error' ? 'alert' : 'status'}>
          <button type="button" className="status-close" onClick={() => setStatus(null)} aria-label="Dismiss message">✕</button>
          <p>{status.text}</p>
          {status.details?.length > 0 && <ul>{status.details.map((d) => <li key={d}>{d}</li>)}</ul>}
        </div>
      )}

      {chars.length === 0 ? (
        <div className="empty">
          <p>{canEdit ? 'No characters yet. Add one to get started; you can drag to reorder later.' : 'Nothing here yet.'}</p>
          {canEdit && (
            <button type="button" className="btn primary"
              onClick={() => setEditing({ character: blankCharacter(newId()), isNew: true })}>Add your first character</button>
          )}
        </div>
      ) : (
        <CharacterTable characters={chars} canEdit={canEdit} onMove={move}
          selectedId={selectedId} onOpen={open} />
      )}

      {canEdit && (
        <div className="share">
          <label className="switch">
            <input type="checkbox" checked={pool.isPublic} onChange={toggleVisibility} disabled={busy} />
            <span>Anyone with your link can view this warband</span>
          </label>
          {pool.isPublic && (
            <button type="button" className="btn ghost" onClick={copyShare}>Copy share link</button>
          )}
        </div>
      )}

      {viewing && (
        <ArmoryView key={viewing.id} character={viewing} region={pool.region} ruleset={pool.ruleset} canEdit={canEdit}
          onEdit={() => { const c = chars.find((x) => x.id === viewing.id) || viewing; setViewing(null); setEditing({ character: c, isNew: false }); }}
          onClose={() => setViewing(null)} />
      )}

      {editing && (
        <CharacterEditor key={editing.character.id} character={editing.character} isNew={editing.isNew}
          region={pool.region} ruleset={pool.ruleset}
          onSave={applyEdit} onDelete={remove} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}
