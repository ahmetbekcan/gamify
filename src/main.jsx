import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import './style.css';
import { api, attempt, coverUrl, gameUrl, link, toast, trashDir, useLoad, useRoute } from './lib.js';
import { Area, Confirm, Cover, Dialog, Icon, Toasts } from './ui.jsx';
import { STARTS } from '../shared/gdd.js';
import { Controls } from './boxes.jsx';
import { ControlsPage } from './controls.jsx';
import { Details } from './details.jsx';
import { Game } from './game.jsx';
import { Ago, Backup } from './backup.jsx';

const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';

function App() {
  const route = useRoute();
  const [modal, setModal] = useState(null);
  const [tick, setTick] = useState(0);
  const inbox = useLoad('/inbox');
  const sync = useLoad('/sync');
  const controls = useLoad('/controls');
  const inGame = route[0] === 'g' && route[1];

  useEffect(() => {
    const on = e => {
      // AltGr reports Ctrl+Alt on some keyboards, so Alt has to be alone.
      const add = e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN';
      const find = (e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyK';
      if (add || find) { e.preventDefault(); setModal(add ? 'add' : 'search'); }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  const theme = () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    localStorage.theme = t;
  };
  const close = () => setModal(null);

  return <>
    <header className="top">
      <a className="logo" href="#/">Gamify</a>
      <nav aria-label="Main">
        <a href="#/" aria-current={route.length ? undefined : 'page'}>Games</a>
        <a href="#/inbox" aria-current={route[0] === 'inbox' ? 'page' : undefined}>Inbox{inbox.data?.length > 0 && <b className="count">{inbox.data.length}</b>}</a>
        <a href="#/controls" aria-current={route[0] === 'controls' ? 'page' : undefined}>Controls</a>
        <a href="#/backup" aria-current={route[0] === 'backup' ? 'page' : undefined}>Backup</a>
      </nav>
      <span className="grow" />
      {sync.data?.lastSync && <a className="synced" href="#/backup">Synced <Ago iso={sync.data.lastSync} /></a>}
      <button className="btn quiet" onClick={() => setModal('search')} aria-label="Search"><Icon name="search" /><span className="wide">Search <kbd>Ctrl K</kbd></span></button>
      <button className="icon-btn" onClick={theme} aria-label="Switch between dark and light"><Icon name="sun" /></button>
      <button className="btn primary" onClick={() => setModal('add')} aria-label="Quick add"><Icon name="plus" /><span className="wide">Quick add <kbd>Alt N</kbd></span></button>
    </header>
    {inGame ? <Controls.Provider value={controls.data ?? []}><Game key={route[1]} slug={route[1]} section={route[2]} feature={route[3]} tick={tick} /></Controls.Provider>
      : route[0] === 'controls' ? <ControlsPage controls={controls} slug={route[1]} />
      : route[0] === 'inbox' ? <Inbox inbox={inbox} onAdd={() => setModal('add')} />
      : route[0] === 'backup' ? <Backup sync={sync} />
      : <Home onNew={() => setModal('new')} />}
    {modal === 'add' && <QuickAdd current={inGame} onClose={close} onDone={() => { close(); inbox.reload(); setTick(t => t + 1); }} />}
    {modal === 'search' && <Search onClose={close} />}
    {modal === 'new' && <NewGame onClose={close} onDone={slug => { close(); location.hash = link('g', slug); }} />}
    <Toasts />
  </>;
}

function Home({ onNew }) {
  const { data: games, error, reload } = useLoad('/games');
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const remove = async () => {
    setRemoving(null);
    if (await attempt(() => api('DELETE', gameUrl(removing.slug)))) toast(`Game moved to ${trashDir(removing)}`);
    reload();
  };
  const [filter, setFilter] = useState('all');
  if (!games) return <main className="page">{error && <p className="empty">{error.message}</p>}</main>;
  const used = [...new Set(games.flatMap(g => [...g.statuses, String(g.data.status ?? '')]))].filter(s => s && games.some(g => String(g.data.status) === s));
  const shown = filter === 'all' || !used.includes(filter) ? games : games.filter(g => String(g.data.status) === filter);
  if (!games.length) return (
    <main className="page"><div className="welcome">
      <h1>What is your first game about?</h1>
      <p>Start with a name and one sentence. You can fill in the rest when you know more.</p>
      <button className="btn primary big" onClick={onNew}><Icon name="plus" />New game</button>
    </div></main>
  );
  return (
    <main className="page">
      <div className="page-head"><h1>Games</h1><button className="btn" onClick={onNew}><Icon name="plus" />New game</button></div>
      {used.length > 1 && <div className="chips" role="group" aria-label="Filter by status">
        {['all', ...used].map(s => <button key={s} aria-pressed={filter === s} onClick={() => setFilter(s)}>{cap(s)}</button>)}</div>}
      <div className="games">
        {shown.map(g => (
          <article key={g.slug} className="game-card"><a href={link('g', g.slug)}>
            <Cover slug={g.slug} src={coverUrl(g.slug, g.data.cover)} />
            <div>
              <h2>{g.data.title || 'Untitled'}</h2>
              <p>{g.error ? 'game.yaml cannot be read. Open the game to see why.' : g.data.pitch || 'No pitch yet.'}</p>
              <small>{[cap(String(g.data.status ?? '')), g.data.genre].filter(Boolean).join(', ')}</small>
              {g.progress.slice(0, 3).map(p => <div key={p.title} className="progress"><div className="bar"><i style={{ width: `${p.done / p.total * 100}%` }} /></div><small>{p.title}: {p.done} of {p.total} done</small></div>)}
              {g.progress.length > 3 && <small>and {g.progress.length - 3} more</small>}
            </div>
          </a>
            <footer><button className="icon-btn" disabled={!!g.error} aria-label={`Edit details of ${g.data.title || 'Untitled'}`} title="Edit details" onClick={() => setEditing(g)}><Icon name="edit" /></button>
              <button className="icon-btn" aria-label={`Delete ${g.data.title || 'Untitled'}`} title="Delete game" onClick={() => setRemoving(g)}><Icon name="trash" /></button></footer></article>
        ))}
      </div>
      {editing && <Details slug={editing.slug} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />}
      {removing && <Confirm title="Delete this game?" action="Delete game" onYes={remove} onClose={() => setRemoving(null)}
        text={`"${removing.data.title || 'Untitled'}" and everything in it will move to ${trashDir(removing)}. You can get it back from there.`} />}
    </main>
  );
}

function NewGame({ onClose, onDone }) {
  const [f, set] = useState({ title: '', pitch: '', genre: '' });
  const [from, setFrom] = useState('guided');
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const { data: templates, reload } = useLoad('/templates');
  const mine = templates?.find(t => `my:${t.slug}` === from);
  const submit = async e => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const r = await attempt(() => api('POST', '/games', { ...f, ...(mine ? { template: mine.slug } : from in STARTS ? { start: from } : {}) }));
    setBusy(false);
    if (r) onDone(r.slug);
  };
  const saveName = async () => {
    if (await attempt(() => api('PUT', `/templates/${encodeURIComponent(mine.slug)}`, { title: rename }))) { setRename(null); reload(); }
  };
  const remove = async () => {
    setConfirm(false);
    if (await attempt(() => api('DELETE', `/templates/${encodeURIComponent(mine.slug)}`))) { toast('Template moved to the .trash folder'); setFrom('guided'); }
    reload();
  };
  const option = (id, title, text, disabled) => <button key={id} type="button" disabled={disabled} aria-pressed={from === id} onClick={() => { setFrom(id); setRename(null); }}><b>{title}</b><span>{text}</span></button>;
  return <Dialog title="New game" onClose={onClose} footer={<button className="btn primary" form="new-game" disabled={busy || !f.title.trim()}>Create game</button>}>
    <form id="new-game" onSubmit={submit} className="stack">
      <label className="field"><span>Name</span><input data-autofocus value={f.title} onChange={e => set({ ...f, title: e.target.value })} /></label>
      <label className="field"><span>The idea in one sentence</span><Area minRows={2} value={f.pitch} onChange={pitch => set({ ...f, pitch })} /></label>
      <label className="field"><span>Genre (optional)</span><input value={f.genre} onChange={e => set({ ...f, genre: e.target.value })} /></label>
    </form>
    <h3>Start with</h3>
    <div className="choice" role="group" aria-label="Start with">
      {option('guided', 'Guided', 'All sections, with short questions')}
      {Object.entries(STARTS).map(([id, s]) => option(id, s.title, s.blurb))}
      {templates?.map(t => option(`my:${t.slug}`, t.title, t.error ? 'This file cannot be read' : t.sections.join(', '), !!t.error))}
    </div>
    {mine && (rename === null
      ? <div className="row after"><button className="btn quiet" onClick={() => setRename(mine.title)}>Rename template</button><button className="btn quiet" onClick={() => setConfirm(true)}><Icon name="trash" />Delete template</button></div>
      : <form className="row after" onSubmit={e => { e.preventDefault(); saveName(); }}><input value={rename} onChange={e => setRename(e.target.value)} aria-label="New name for the template" /><button className="btn" disabled={!rename.trim()}>Save name</button></form>)}
    {!templates?.length && <p className="hint after">To make your own template, open a game and click Save template.</p>}
    {confirm && <Confirm title="Delete this template?" action="Delete template" onYes={remove} onClose={() => setConfirm(false)} text={`"${mine.title}" will move to the .trash folder. Games you made with it stay the same.`} />}
  </Dialog>;
}

// A place for a new card, written as "game/board".
const boardUrl = to => { const [g, b] = to.split('/'); return gameUrl(g, 'boards', b); };
const boardName = (games, to) => { const [g, b] = to.split('/'); return games.find(x => x.slug === g).boards.find(x => x.id === b).title; };
const boardOptions = games => games?.flatMap(g => g.boards.map(b => <option key={`${g.slug}/${b.id}`} value={`${g.slug}/${b.id}`}>{g.data.title || 'Untitled'}: {b.title}</option>));

// The first line becomes the feature's name, the rest its description.
const asFeature = text => {
  const [first, ...rest] = text.trim().split('\n');
  return first.length <= 80 ? { title: first, body: rest.join('\n').trim() } : { title: `${first.slice(0, 60).replace(/\s+\S*$/, '')}...`, body: text.trim() };
};

function QuickAdd({ current, onClose, onDone }) {
  const [text, setText] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: games } = useLoad('/games');
  const save = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    const ok = await attempt(() => to ? api('POST', boardUrl(to), asFeature(text)) : api('POST', '/inbox', { text }));
    setBusy(false);
    if (ok) { toast(to ? `Added to ${boardName(games, to)}` : 'Saved to the inbox'); onDone(); }
  };
  const sorted = [...(games ?? [])].sort((a, b) => (b.slug === current) - (a.slug === current));
  return <Dialog title="Quick add" onClose={onClose} footer={<>
    <label className="inline">Save to <select value={to} onChange={e => setTo(e.target.value)}>
      <option value="">Inbox (sort it later)</option>
      {boardOptions(sorted)}</select></label>
    <span className="grow" /><button className="btn primary" onClick={save} disabled={busy || !text.trim()}>Save</button></>}>
    <Area data-autofocus className="big-area" minRows={4} value={text} onChange={setText} aria-label="Your idea"
      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }} />
    <p className="hint">Enter saves. Shift + Enter starts a new line.</p>
  </Dialog>;
}

function Inbox({ inbox, onAdd }) {
  const { data: games } = useLoad('/games');
  const [busy, setBusy] = useState(false);
  const move = async (item, to) => {
    if (busy) return;
    setBusy(true);
    await attempt(async () => {
      if (to === 'new') {
        const f = asFeature(item.text);
        const { slug } = await api('POST', '/games', { title: f.title, pitch: f.body });
        await api('DELETE', `/inbox/${item.id}`);
        location.hash = link('g', slug);
      } else {
        await api('POST', boardUrl(to), asFeature(item.text));
        await api('DELETE', `/inbox/${item.id}`);
        toast(`Moved to ${boardName(games, to)}`);
      }
    });
    await inbox.reload();
    setBusy(false);
  };
  const remove = async item => { await attempt(() => api('DELETE', `/inbox/${item.id}`)); inbox.reload(); };
  return (
    <main className="page narrow">
      <div className="page-head"><h1>Inbox</h1></div>
      {inbox.error && !inbox.data && <p className="empty">{inbox.error.message}</p>}
      {inbox.data?.length === 0 && <div className="empty"><p>Nothing to sort. Thoughts you save with Quick add wait here until you give them a place.</p><button className="btn" onClick={onAdd}><Icon name="plus" />Add a thought</button></div>}
      <ul className="inbox">{inbox.data?.map(i => (
        <li key={i.id}><p>{i.text}</p><div><small>{i.date}</small><span className="grow" />
          <select aria-label="Move this thought" value="" disabled={busy} onChange={e => move(i, e.target.value)}>
            <option value="" disabled>Move to...</option><option value="new">A new game</option>
            {boardOptions(games)}</select>
          <button className="icon-btn" aria-label="Delete this thought" onClick={() => remove(i)}><Icon name="trash" /></button></div></li>))}</ul>
    </main>
  );
}

function Search({ onClose }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState([]);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      const r = q.trim() ? await attempt(() => api('GET', `/search?q=${encodeURIComponent(q)}`)) : [];
      if (live && r) { setHits(r); setAt(0); }
    }, 120);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const go = h => { onClose(); location.hash = h.inbox ? '#/inbox' : link('g', ...[h.game, h.section, h.feature].filter(Boolean)); };
  const key = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(i => Math.max(0, Math.min(hits.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))); }
    if (e.key === 'Enter' && hits[at]) go(hits[at]);
  };
  return <Dialog title="Search" onClose={onClose} className="search">
    <input data-autofocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={key} aria-label="Search all games" />
    <ul>{hits.map((h, i) => <li key={i}><button className={i === at ? 'on' : ''} onClick={() => go(h)} onMouseMove={() => setAt(i)}>
      <b>{h.title}</b>{h.gameTitle && <small> in {h.gameTitle}</small>}{h.snippet && <span>{h.snippet}</span>}</button></li>)}</ul>
    {q.trim() && !hits.length && <p className="hint">No matches for "{q}".</p>}
  </Dialog>;
}

createRoot(document.getElementById('root')).render(<App />);
