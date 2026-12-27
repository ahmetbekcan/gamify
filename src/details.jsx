import { useRef, useState } from 'react';
import { api, attempt, coverUrl, gameUrl, useLoad } from './lib.js';
import { Area, Cover, Dialog, Icon } from './ui.jsx';
import { ChoiceSelect, ChoicesDialog } from './fields.jsx';
import { PICTURE_TYPES } from './boxes.jsx';
import { statusesOf } from '../shared/gdd.js';

// The facts about a game: what the homepage shows and what game.yaml holds. Nothing else changes them.
export function Details({ slug, ...rest }) {
  const { data: game, error } = useLoad(gameUrl(slug));
  if (game) return <Form game={game} {...rest} />;
  return error && <Dialog title="Edit details" className="small" onClose={rest.onClose}><p>{error.message}</p></Dialog>;
}

function Form({ game, onClose, onDone }) {
  const saved = game.docs.game;
  const [f, setF] = useState(() => Object.fromEntries(['title', 'status', 'pitch', 'genre', 'platform', 'cover'].map(k => [k, String(saved.data[k] ?? '')])));
  const [statuses, setStatuses] = useState(() => statusesOf(game));
  const [images, setImages] = useState(game.images);
  const [own, setOwn] = useState(false);
  const [choices, setChoices] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const set = patch => setF(x => ({ ...x, ...patch }));
  const field = (k, label, rest) => <label className="field"><span>{label}</span><input value={f[k]} onChange={e => set({ [k]: e.target.value })} {...rest} /></label>;
  const upload = async file => {
    if (!file || busy) return;
    setBusy(true);
    const r = await attempt(() => api('POST', `${gameUrl(game.slug, 'images')}?name=${encodeURIComponent(file.name)}`, file, { 'Content-Type': file.type }));
    setBusy(false);
    if (r) { setImages(l => [...l, r.file]); set({ cover: `images/${r.file}` }); }
  };
  const save = async e => {
    e.preventDefault();
    if (busy || !f.title.trim()) return;
    setBusy(true);
    const r = await attempt(() => api('PUT', gameUrl(game.slug), { ...f, ...(own ? { statuses } : {}) }));
    setBusy(false);
    if (r) onDone();
  };
  return <Dialog title="Edit details" onClose={onClose} footer={<button className="btn primary" form="details" disabled={busy || !f.title.trim() || !!saved.error}>Save</button>}>
    {saved.error && <p role="alert">{saved.error}. Fix the file in a text editor.</p>}
    <form id="details" onSubmit={save} className="stack">
      {field('title', 'Name', { 'data-autofocus': true })}
      <label className="field"><span>The idea in one sentence</span><Area minRows={2} value={f.pitch} onChange={pitch => set({ pitch })} /></label>
      <label className="field"><span>Status</span><ChoiceSelect label="Status" value={f.status} options={statuses} show={s => s[0].toUpperCase() + s.slice(1)} onChange={status => set({ status })} onEdit={() => setChoices(true)} /></label>
      {field('genre', 'Genre')}
      {field('platform', 'Platform')}
    </form>
    <h3>Image</h3>
    <div className="pick" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); upload(e.dataTransfer.files[0]); }}>
      <button type="button" className="drop" disabled={busy} onClick={() => input.current.click()}><Icon name="plus" /><b>{busy ? 'Adding...' : 'Choose a picture'}</b></button>
      <button type="button" aria-pressed={!f.cover} aria-label="Drawn image" onClick={() => set({ cover: '' })}><Cover slug={game.slug} /></button>
      {images.map(n => `images/${n}`).map(c => <button type="button" key={c} aria-pressed={c === f.cover} aria-label={c} onClick={() => set({ cover: c })}><Cover slug={game.slug} src={coverUrl(game.slug, c)} /></button>)}
    </div>
    <input ref={input} type="file" accept={PICTURE_TYPES} hidden onChange={e => { upload(e.target.files[0]); e.target.value = ''; }} />
    {choices && <ChoicesDialog title="Status" options={statuses} onClose={() => setChoices(false)} onSave={(_, list, now) => { setStatuses(list); setOwn(true); set({ status: now(f.status) }); }} />}
  </Dialog>;
}
