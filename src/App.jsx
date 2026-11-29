import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { poolLabel } from './format.js';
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

function PoolTabs({ pools, activeId, onPick, onNew }) {
  return (
    <nav className="pool-tabs" aria-label="Warbands">
      {pools.map((p) => (
        <button type="button" key={p.id} className={`tab ${p.id === activeId ? 'on' : ''}`}
          aria-current={p.id === activeId ? 'page' : undefined} onClick={() => onPick(p.id)}>
          {poolLabel(p)} <span className="tab-count">{p.characterCount}</span>
        </button>
      ))}
      {onNew && <button type="button" className="tab tab-new" onClick={onNew}>New warband</button>}
    </nav>
  );
}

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
  const [pools, setPools] = useState(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [syncCount, setSyncCount] = useState(0); // remounts the open warband after a sync

  const sync = useCallback(async () => {
    setSyncing(true); setSyncResult(null);
    try {
      const d = await api.sync();
      setPools(d.pools);
      setSyncResult(d);
      setSyncCount((n) => n + 1);
    } catch (e) {
      setSyncResult({ error: e });
      api.myPools().then((d) => setPools(d.pools));
    } finally { setSyncing(false); }
  }, []);

  // Straight after Battle.net sign-in, pull the account's characters in.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has('signedin')) {
      q.delete('signedin');
      window.history.replaceState(null, '', `${window.location.pathname}${q.size ? `?${q}` : ''}`);
      sync();
    } else {
      api.myPools().then((d) => setPools(d.pools));
    }
  }, [sync]);

  if (!pools) return <p className="hint pad">{syncing ? 'Pulling your characters from the armory…' : 'Loading…'}</p>;

  const create = async (region, ruleset) => {
    setBusy(true);
    try {
      const { pool } = await api.createPool(region, ruleset);
      setPools((prev) => (prev.some((p) => p.id === pool.id) ? prev : [...prev, pool]));
      setCreating(false);
      go(`/?warband=${pool.id}`);
    } finally { setBusy(false); }
  };

  if (pools.length === 0 || creating) {
    return (
      <main className="start frame">
        {syncResult && <SyncSummary result={syncResult} onDismiss={() => setSyncResult(null)} />}
        <h1>{pools.length === 0 ? 'Where will you be playing?' : 'New warband'}</h1>
        <p className="muted">Each region and ruleset gets its own warband, so you can plan a Hardcore set separately from your PvP characters.</p>
        {pools.length === 0 && (
          <p className="muted">
            Already playing? <button type="button" className="btn small" onClick={sync} disabled={syncing}>
              {syncing ? 'Syncing…' : 'Sync with Battle.net'}
            </button> to build your warbands from the armory.
          </p>
        )}
        <NewPoolForm existing={pools} onCreate={create} busy={busy} onCancel={pools.length ? () => setCreating(false) : null} />
      </main>
    );
  }

  const active = pools.find((p) => p.id === route.pool) || pools[0];
  return (
    <main>
      <PoolTabs pools={pools} activeId={active.id} onPick={(id) => go(`/?warband=${id}`)} onNew={() => setCreating(true)} />
      {syncResult && <SyncSummary result={syncResult} onDismiss={() => setSyncResult(null)} />}
      <PoolView key={`${active.id}/${syncCount}`} poolId={active.id} onSync={sync} syncing={syncing} />
    </main>
  );
}

function SharedPools({ handle, route, go, me }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api.userPools(handle).then(setData).catch(setError); }, [handle]);

  if (error) return <main className="landing frame"><p className="status status-error">{error.message}</p></main>;
  if (!data) return <p className="hint pad">Loading…</p>;
  if (data.pools.length === 0) {
    return <main className="landing frame"><p>{data.owner.battletag.split('#')[0]} hasn't shared any warbands.</p></main>;
  }
  const active = data.pools.find((p) => p.id === route.pool) || data.pools[0];
  return (
    <main>
      <PoolTabs pools={data.pools} activeId={active.id}
        onPick={(id) => go(`/u/${encodeURIComponent(handle)}?warband=${id}`)} />
      <PoolView key={active.id} poolId={active.id} />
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
