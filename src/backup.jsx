import { useEffect, useState } from 'react';
import { api, toast, useLoad } from './lib.js';
import { Confirm, Icon } from './ui.jsx';

export function ago(iso) {
  const min = Math.floor((Date.now() - new Date(iso)) / 60000);
  const say = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  return min < 1 ? 'just now' : min < 60 ? say(min, 'minute') : min < 1440 ? say(Math.floor(min / 60), 'hour') : say(Math.floor(min / 1440), 'day');
}
// Rerenders once a minute, so "5 minutes ago" stays true.
export function Ago({ iso }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t); }, []);
  return ago(iso);
}

const files = n => `${n} ${n === 1 ? 'file' : 'files'}`;

export function Backup({ sync }) {
  const s = sync.data;
  const { data: games } = useLoad('/games');
  // Games have ids for folder names, so their titles are shown instead.
  const nice = p => {
    const parts = p.replace(/\.(md|yaml)$/, '').split('/');
    if (parts[0] === 'games') { const g = games?.find(x => x.slug === parts[1]); parts.splice(0, 2, g ? g.data.title || 'Untitled' : 'Deleted game'); }
    return parts.join(' / ');
  };
  const [form, setForm] = useState({ url: '', name: null, email: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(null);
  const [choices, setChoices] = useState({});
  const [confirm, setConfirm] = useState(false);

  const run = async (url, body) => {
    if (busy) return;
    setBusy(true); setError('');
    let next = conflict;
    try {
      const r = await api('POST', url, body);
      setChoices({});
      next = r.result === 'conflict' ? r : null;
      if (r.result === 'done') toast(r.sent || r.received ? `Synced. ${files(r.sent)} uploaded, ${files(r.received)} downloaded.` : 'Everything is already up to date.');
    } catch (e) { setError(e.message); }
    // Shown together, so nothing moves or stays disabled under the mouse.
    await sync.reload();
    setConflict(next);
    setBusy(false);
  };
  const disconnect = async () => {
    setConfirm(false);
    try { await api('DELETE', '/sync'); setConflict(null); setError(''); } catch (e) { setError(e.message); }
    sync.reload();
  };

  const page = body => <main className="page narrow"><div className="page-head"><h1>Backup</h1></div>{body}</main>;
  if (!s) return page(sync.error && <p className="empty">{sync.error.message}</p>);
  const where = <p className="hint">Your ideas are in <code>{s.dir}</code></p>;
  if (!s.git) return page(<div className="stack">
    <p>{s.oldGit ? `Backup needs Git 2.38 or newer. This computer has ${s.oldGit}.` : 'Backup needs Git, a free program that is not installed on this computer yet.'} Install it, then restart Gamify.</p>
    <a className="btn primary fit" href="https://git-scm.com/downloads" target="_blank" rel="noreferrer">Get Git</a>{where}</div>);
  if (s.foreign) return page(<div className="stack"><p>Your ideas folder is already a Git repo that Gamify did not create, so Gamify leaves it alone. Keep using your own Git tools to back it up.</p>{where}</div>);

  const alert = error && <div className="notice" role="alert"><p>{error}</p></div>;
  if (!s.connected) {
    const owner = /github\.com[/:]([^/]+)\//.exec(form.url)?.[1] ?? '';
    const name = form.name ?? (s.name || owner), email = form.email ?? s.email ?? '';
    return page(<form className="stack" onSubmit={e => { e.preventDefault(); run('/sync/connect', { url: form.url, name, email }); }}>
      <p>Keep a copy of your ideas in your own private GitHub repo. You can also use it to work on several computers.</p>
      <p><a className="link" href="https://github.com/new" target="_blank" rel="noreferrer">Create a repo on GitHub</a>, choose <b>Private</b>, leave it empty, and paste its link here.</p>
      {alert}
      <label className="field"><span>Repo link</span><input value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} /></label>
      <div className="facts tight">
        <label className="field"><span>Name on saved versions</span><input value={name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field"><span>Email on saved versions</span><input value={email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
      </div>
      <p className="hint">To keep your real email private, use the noreply address from your <a className="link" href="https://github.com/settings/emails" target="_blank" rel="noreferrer">GitHub email settings</a>.</p>
      <button className="btn primary fit" disabled={busy || !form.url.trim() || !name.trim() || !email.trim()}>{busy ? 'Connecting...' : 'Connect and sync'}</button>
      <p className="hint" role="status">{busy ? 'If a GitHub sign-in window opens, finish it there.' : 'Gamify never sees your password. Git handles the sign-in.'}</p>
      {where}
    </form>);
  }

  const web = s.url.replace(/\.git$/, '');
  const ready = conflict?.files.every(f => choices[f.path]);
  return page(<div className="stack">
    <section className="sync-card">
      <div><h2>{s.lastSync ? <>Synced <Ago iso={s.lastSync} /></> : 'Not synced yet'}</h2>
        <p role="status">{busy ? 'If a GitHub sign-in window opens, finish it there.' : s.pending ? 'You have changes that are not on GitHub yet.' : 'No new changes on this computer.'}</p></div>
      <button className={`btn big ${conflict ? '' : 'primary'}`} disabled={busy} onClick={() => run('/sync', {})}>{busy ? 'Syncing...' : 'Sync now'}</button>
    </section>
    {alert}
    {conflict && <section className="stack">
      <div><h2>Which version do you want to keep?</h2><p className="hint">These were changed both here and on GitHub. Nothing has been combined yet. All other changes will be kept from both sides.</p></div>
      {conflict.files.map(f => <div key={f.path} className="clash" role="radiogroup" aria-label={nice(f.path)}>
        <h3>{nice(f.path)}</h3>
        {[['mine', 'This computer', f.mineDeleted], ['theirs', 'GitHub', f.theirsDeleted]].map(([side, label, deleted]) => (
          <label key={side} className={choices[f.path] === side ? 'on' : ''}>
            <span><input type="radio" name={f.path} checked={choices[f.path] === side} onChange={() => setChoices({ ...choices, [f.path]: side })} />{label}</span>
            {deleted ? <em>Deleted here</em> : f.clashes.length ? f.clashes.map((c, i) => <pre key={i}>{c[side] || '(empty)'}</pre>) : <em>{f.mineDeleted || f.theirsDeleted ? 'Changed and kept' : 'A different file'}</em>}
          </label>))}
      </div>)}
      <button className="btn primary fit" disabled={busy || !ready} onClick={() => run('/sync', { key: conflict.key, choices })}>Keep these and sync</button>
    </section>}
    <p>Connected to <a className="link" href={web} target="_blank" rel="noreferrer">{web.replace('https://github.com/', '')}</a></p>
    {where}
    <div className="danger-zone"><button className="btn quiet" disabled={busy} onClick={() => setConfirm(true)}>Disconnect</button></div>
    {confirm && <Confirm title="Disconnect from GitHub?" action="Disconnect" onYes={disconnect} onClose={() => setConfirm(false)} text="Your ideas stay on this computer and on GitHub. They just stop syncing until you connect again." />}
  </div>);
}
