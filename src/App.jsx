import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { poolLabel, warbandName } from './format.js';
import PoolView from './components/PoolView.jsx';
import NewPoolForm from './components/NewPoolForm.jsx';
import { SceneProvider } from './components/Scene.jsx';

// Routes: "/"               your warbands (signed in) or the sign-in page
//         "/u/<handle>"     someone's public warbands, read-only
//         "?warband=<id>"   which warband tab is open on either page
//                           (?pool=<id> still works for links shared before the rename)
function useRoute() {
  const read = () => {
    const m = window.location.pathname.match(/^\/u\/([^/]+)/);
    const q = new URLSearchParams(window.location.search);
    const pool = q.get('warband') || q.get('pool');
    return { handle: m ? decodeURIComponent(m[1]) : null, pool: pool ? Number(pool) : null };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const go = useCallback((path) => { window.history.pushState(null, '', path); setRoute(read()); }, []);
  return [route, go];
}

const SIGNIN_ERRORS = {
  cancelled: 'Sign-in was cancelled.',
  expired: 'That sign-in link expired. Try again.',
  token: "Battle.net didn't accept the sign-in. Try again.",
  userinfo: "Battle.net didn't return your BattleTag. Try again.",
};

function Header({ me, onSignOut, go }) {
  return (
    <header className="site-head">
      <a className="brand" href="/" onClick={(e) => { e.preventDefault(); go('/'); }}>
        <svg className="brand-crest" viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
          <defs>
            <linearGradient id="crest-gold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fff3c4" /><stop offset="0.45" stopColor="#e3b04b" /><stop offset="1" stopColor="#8a5a1c" />
            </linearGradient>
            <radialGradient id="crest-fill" cx="0.5" cy="0.35" r="0.7">
              <stop offset="0" stopColor="#d0402f" /><stop offset="1" stopColor="#450d0b" />
            </radialGradient>
          </defs>
          <path d="M16 2.5l11 6v9c0 6-4.6 10.6-11 12.8C9.6 28.1 5 23.5 5 17.5v-9z" fill="url(#crest-fill)" stroke="url(#crest-gold)" strokeWidth="2.2" />
          <path d="M11.5 10.5h9M11.5 10.5v12M11.5 16h7" stroke="url(#crest-gold)" strokeWidth="2.6" fill="none" strokeLinecap="square" />
        </svg>
        <span className="brand-text"><span className="brand-small">Forever</span><span className="brand-big">Warband</span></span>
      </a>
      <div className="site-user">
        {me?.user ? (
          <>
            <span className="battletag">{me.user.battletag}</span>
            <button type="button" className="btn ghost small" onClick={onSignOut}>Sign out</button>
          </>
        ) : me ? (
          <a className="btn small" href="/api/auth/login">Sign in with Battle.net</a>
        ) : null}
      </div>
    </header>
  );
}

// Warbands grouped by region + ruleset, in first-seen order; within a group
// the owner's own warband comes first, then guests in the order added.
function groupByRuleset(warbands) {
  const groups = [];
  for (const w of warbands) {
    const key = `${w.pool.region}/${w.pool.ruleset}`;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, pool: w.pool, warbands: [] }));
    g.warbands.push(w);
  }
  for (const g of groups) g.warbands.sort((a, b) => Number(Boolean(a.pool.guestName)) - Number(Boolean(b.pool.guestName)));
  return groups;
}

// "+ Guest warband": a tab that opens into a name box.
function AddGuestTab({ onAdd }) {
  const [name, setName] = useState(null); // non-null while open
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  if (name == null) {
    return <button type="button" className="subtab subtab-new" onClick={() => setName('')}>+ Guest warband</button>;
  }
  const close = () => { setName(null); setError(null); };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await onAdd(name); close(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form className="guest-new" onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <input type="text" value={name} maxLength={24} autoFocus placeholder="Whose warband? e.g. Trigg"
        aria-label="Guest's name" onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="btn small primary" disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add'}</button>
      <button type="button" className="btn ghost small" onClick={close}>Cancel</button>
      {error && <span className="guest-new-error" role="alert">{error}</span>}
    </form>
  );
}

// Two rows of tabs: region + ruleset on top, then whose warband underneath.
function WarbandTabs({ warbands, active, mine, onPick, onNew, onAddGuest }) {
  const groups = groupByRuleset(warbands);
  const group = groups.find((g) => g.warbands.includes(active));
  const showSubtabs = onAddGuest || group.warbands.length > 1;
  return (
    <>
      <nav className="pool-tabs" aria-label="Rulesets">
        {groups.map((g) => {
          const on = g === group;
          const count = g.warbands[0].characters.length;
          return (
            <button type="button" key={g.key} className={`tab ${on ? 'on' : ''}`}
              aria-current={on ? 'page' : undefined} onClick={() => onPick(g.warbands[0].pool.id)}>
              {poolLabel(g.pool)} <span className="tab-count">{count}</span>
            </button>
          );
        })}
        {onNew && <button type="button" className="tab tab-new" onClick={onNew}>New warband</button>}
      </nav>
      {showSubtabs && (
        <nav className="warband-tabs" aria-label="Warbands">
          {group.warbands.map((w) => {
            const on = w === active;
            return (
              <button type="button" key={w.pool.id} className={`subtab ${on ? 'on' : ''} ${w.pool.guestName ? 'guest' : ''}`}
                aria-current={on ? 'page' : undefined} onClick={() => onPick(w.pool.id)}>
                {warbandName(w.pool, mine)} <span className="tab-count">{w.characters.length}</span>
              </button>
            );
          })}
          {onAddGuest && <AddGuestTab key={group.key} onAdd={(name) => onAddGuest(group.pool, name)} />}
        </nav>
      )}
    </>
  );
}

// Keeps a list of loaded warbands current as one is saved or removed.
const replaceWarband = (list, w) => list.map((x) => (x.pool.id === w.pool.id ? { ...w, canEdit: x.canEdit } : x));

function Landing({ me }) {
  const signinError = new URLSearchParams(window.location.search).get('signin');
  return (
    <main className="hero">
      <div className="hero-body">
        <h1>Create your Forever Warband</h1>
        <p>Plan your warband tracking their faction, race, class, names, levels and professions.</p>
        {signinError && <p className="status status-error" role="alert">{SIGNIN_ERRORS[signinError] || 'Sign-in failed. Try again.'}</p>}
        <a className="btn primary large" href="/api/auth/login">Sign in with Battle.net</a>
        {me.devLogin && (
          <p className="hint">Local development: <a href="/api/auth/dev?as=Gilgidim%231234">sign in as a test user</a>.</p>
        )}
      </div>
    </main>
  );
}

function DismissButton({ onClick }) {
  return <button type="button" className="status-close" onClick={onClick} aria-label="Dismiss message">✕</button>;
}

function SyncSummary({ result, onDismiss }) {
  if (result.error) {
    return (
      <div className="status status-error" role="alert">
        <DismissButton onClick={onDismiss} />
        <p>Sync failed: {result.error.message}</p>
      </div>
    );
  }
  const { added, linked, updated, skipped, signInAgain } = result;
  const parts = [
    added.length && `added ${added.length}`,
    linked.length && `linked ${linked.length} you'd entered by hand`,
    updated && `refreshed ${updated}`,
  ].filter(Boolean);
  return (
    <div className={`status ${skipped.length || signInAgain ? '' : 'status-ok'}`} role="status">
      <DismissButton onClick={onDismiss} />
      <p>
        {parts.length ? `Synced with Battle.net: ${parts.join(', ')}.` : 'Synced with Battle.net: nothing new found.'}
        {signInAgain && <> Your Battle.net sign-in has expired, so new characters weren't picked up. <a href="/api/auth/login">Sign in again</a>.</>}
      </p>
      {skipped.length > 0 && <ul>{skipped.map((s) => <li key={s.name}>{s.name}: {s.reason}</li>)}</ul>}
    </div>
  );
}

function MyPools({ me, route, go }) {
  const [warbands, setWarbands] = useState(null); // [{ pool, characters, canEdit }]
  const [loadError, setLoadError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [syncCount, setSyncCount] = useState(0); // remounts the open warband after a sync

  const sync = useCallback(async () => {
    setSyncing(true); setSyncResult(null);
    try {
      const d = await api.sync();
      setWarbands(d.warbands);
      setSyncResult(d);
      setSyncCount((n) => n + 1);
    } catch (e) {
      setSyncResult({ error: e });
      api.myWarbands().then((d) => setWarbands(d.warbands)).catch(setLoadError);
    } finally { setSyncing(false); }
  }, []);

  // Every warband (yours and your guests') loads once, here; switching tabs
  // only shows what's already loaded. Straight after Battle.net sign-in, a
  // sync pulls the account's characters in instead.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has('signedin')) {
      q.delete('signedin');
      window.history.replaceState(null, '', `${window.location.pathname}${q.size ? `?${q}` : ''}`);
      sync();
    } else {
      api.myWarbands().then((d) => setWarbands(d.warbands)).catch(setLoadError);
    }
  }, [sync]);

  if (loadError && !warbands) return <main className="landing frame"><p className="status status-error">{loadError.message}</p></main>;
  if (!warbands) return <p className="hint pad">{syncing ? 'Pulling your characters from the armory…' : 'Loading…'}</p>;

  const add = (w) => setWarbands((prev) => (prev.some((x) => x.pool.id === w.pool.id) ? prev : [...prev, w]));

  const create = async (region, ruleset) => {
    setBusy(true);
    try {
      const w = await api.createPool(region, ruleset);
      add(w);
      setCreating(false);
      go(`/?warband=${w.pool.id}`);
    } finally { setBusy(false); }
  };

  const addGuest = async (pool, name) => {
    const w = await api.createPool(pool.region, pool.ruleset, name);
    add(w);
    go(`/?warband=${w.pool.id}`);
  };

  if (warbands.length === 0 || creating) {
    const pools = warbands.filter((w) => !w.pool.guestName).map((w) => w.pool);
    return (
      <main className="start frame">
        {syncResult && <SyncSummary result={syncResult} onDismiss={() => setSyncResult(null)} />}
        <h1>{warbands.length === 0 ? 'Where will you be playing?' : 'New warband'}</h1>
        <p className="muted">Each region and ruleset gets its own warband, so you can plan a Hardcore set separately from your PvP characters.</p>
        {warbands.length === 0 && (
          <p className="muted">
            Already playing? <button type="button" className="btn small" onClick={sync} disabled={syncing}>
              {syncing ? 'Syncing…' : 'Sync with Battle.net'}
            </button> to build your warbands from the armory.
          </p>
        )}
        <NewPoolForm existing={pools} onCreate={create} busy={busy} onCancel={warbands.length ? () => setCreating(false) : null} />
      </main>
    );
  }

  const active = warbands.find((w) => w.pool.id === route.pool) || warbands[0];
  // After deleting a guest warband, fall back to your own in that ruleset.
  const onDeleted = () => {
    const rest = warbands.filter((w) => w !== active);
    const home = rest.find((w) => w.pool.region === active.pool.region && w.pool.ruleset === active.pool.ruleset) || rest[0];
    setWarbands(rest);
    go(home ? `/?warband=${home.pool.id}` : '/');
  };
  return (
    <main>
      <WarbandTabs warbands={warbands} active={active} mine onPick={(id) => go(`/?warband=${id}`)}
        onNew={() => setCreating(true)} onAddGuest={addGuest} />
      {syncResult && <SyncSummary result={syncResult} onDismiss={() => setSyncResult(null)} />}
      <PoolView key={`${active.pool.id}/${syncCount}`} warband={active} mine
        onUpdate={(w) => setWarbands((prev) => replaceWarband(prev, w))} onDeleted={onDeleted}
        onSync={sync} syncing={syncing} />
    </main>
  );
}

function SharedPools({ handle, route, go, me }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api.userPools(handle).then(setData).catch(setError); }, [handle]);

  if (error) return <main className="landing frame"><p className="status status-error">{error.message}</p></main>;
  if (!data) return <p className="hint pad">Loading…</p>;
  const { warbands } = data;
  if (warbands.length === 0) {
    return <main className="landing frame"><p>{data.owner.battletag.split('#')[0]} hasn't shared any warbands.</p></main>;
  }
  const active = warbands.find((w) => w.pool.id === route.pool) || warbands[0];
  const setWarbands = (fn) => setData((d) => ({ ...d, warbands: fn(d.warbands) }));
  return (
    <main>
      <WarbandTabs warbands={warbands} active={active} mine={data.isOwner}
        onPick={(id) => go(`/u/${encodeURIComponent(handle)}?warband=${id}`)} />
      <PoolView key={active.pool.id} warband={active} mine={data.isOwner}
        onUpdate={(w) => setWarbands((prev) => replaceWarband(prev, w))}
        onDeleted={() => { setWarbands((prev) => prev.filter((w) => w !== active)); go(`/u/${encodeURIComponent(handle)}`); }} />
      {!me.user && (
        <p className="hint pad">Want your own warband? <a href="/api/auth/login">Sign in with Battle.net</a>.</p>
      )}
    </main>
  );
}

export default function App() {
  const [route, go] = useRoute();
  const [me, setMe] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { api.me().then(setMe).catch(setError); }, []);

  const signOut = async () => { await api.logout(); window.location.href = '/'; };

  let body;
  if (error) body = <main className="landing frame"><p className="status status-error">Couldn't reach the server: {error.message}</p></main>;
  else if (!me) body = <p className="hint pad">Loading…</p>;
  else if (route.handle) body = <SharedPools handle={route.handle} route={route} go={go} me={me} />;
  else if (!me.user) body = <Landing me={me} />;
  else body = <MyPools me={me} route={route} go={go} />;

  return (
    <SceneProvider>
      <div className="app">
        <Header me={me} onSignOut={signOut} go={go} />
        {body}
        <footer className="site-foot">
          <p>Fan-made planner. World of Warcraft and Blizzard are trademarks of Blizzard Entertainment.</p>
          <p className="site-version">
            v{__BUILD__.version}{__BUILD__.commit && ` · ${__BUILD__.commit}`} · built {new Date(__BUILD__.builtAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </footer>
      </div>
    </SceneProvider>
  );
}
