import { useEffect, useRef, useState } from 'react';
import { api, attempt, gameUrl, link, toast, trashDir, useLoad } from './lib.js';
import { Confirm, Dialog, Icon } from './ui.jsx';
import { BOARD_COLUMNS, SECTIONS, hasContent, isBuiltIn, missingStandard, newSectionId } from '../shared/gdd.js';

export const swap = (list, a, b) => list.map((x, i) => i === a ? list[b] : i === b ? list[a] : x);
export const Move = ({ name, first, last, disabled, onMove }) => <>
  <button className="icon-btn" disabled={disabled || first} aria-label={`Move ${name} up`} onClick={() => onMove(-1)}><Icon name="up" /></button>
  <button className="icon-btn" disabled={disabled || last} aria-label={`Move ${name} down`} onClick={() => onMove(1)}><Icon name="down" /></button></>;

export function AddSection({ game, board, saveTemplate, onClose }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async e => {
    e.preventDefault();
    const title = name.trim();
    if (busy || !title) return;
    setBusy(true);
    let id;
    // Adding a standard section again, by its name, brings back what it starts with too. A new board is only a board.
    const ok = await saveTemplate((l, fresh) => {
      const base = missingStandard(l, title) ?? { id: newSectionId(fresh, title), title, blurb: '', questions: [] };
      id = base.id;
      return [...l, { ...base, ...(board ? { board: true, columns: base.columns ?? BOARD_COLUMNS, start: base.start ?? '' } : {}) }];
    });
    setBusy(false);
    if (ok) { onClose(); location.hash = link('g', game.slug, id); }
  };
  return <Dialog title={board ? 'Add board' : 'Add page'} className="small" onClose={onClose} footer={<button className="btn primary" form="add-section" disabled={busy || !name.trim()}>Create</button>}>
    <form id="add-section" onSubmit={create}><label className="field"><span>Name</span>
      <input data-autofocus value={name} onChange={e => setName(e.target.value)} /></label></form>
  </Dialog>;
}

export function EditSections({ game, template, current, saveTemplate, onClose }) {
  const [removing, setRemoving] = useState(null);
  // Changes wait for each other, so quick clicks are never lost.
  const queue = useRef(Promise.resolve());
  const save = change => (queue.current = queue.current.then(() => saveTemplate(change)));
  const patch = (id, p) => save(l => l.map(s => s.id === id ? { ...s, ...p } : s));
  const move = (id, by) => save(l => { const i = l.findIndex(s => s.id === id), to = i + by; return i < 0 || to < 0 || to >= l.length ? l : swap(l, i, to); });
  const remove = async s => {
    setRemoving(null);
    if (!await attempt(() => api('DELETE', gameUrl(game.slug, 'docs', s.id)))) return;
    if (await save(l => l.filter(x => x.id !== s.id))) toast(hasContent(game, s.id) ? `Section moved to ${trashDir(game)}` : 'Section deleted');
    if (current === s.id) { onClose(); location.hash = link('g', game.slug); }
  };
  return <Dialog title="Edit sections" onClose={onClose}>
    <ul className="edit-list">{template.map((s, i) => <li key={s.id}>
      <Rename value={s.title} onSave={title => patch(s.id, { title })} />
      <Move name={s.title} first={i === 0} last={i === template.length - 1} onMove={by => move(s.id, by)} />
        <button className="icon-btn" aria-label={`Delete ${s.title}`} onClick={() => setRemoving(s)}><Icon name="trash" /></button></li>)}</ul>
    {removing && <DeleteSection game={game} section={removing} onYes={() => remove(removing)} onClose={() => setRemoving(null)} />}
  </Dialog>;
}

function Rename({ value, onSave }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const done = () => { const t = text.trim(); if (!t) setText(value); else if (t !== value) onSave(t); };
  return <input value={text} onChange={e => setText(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); }} aria-label={`Name of ${value}`} />;
}

const DeleteSection = ({ game, section, ...rest }) => <Confirm title="Delete this section?" action="Delete section" {...rest}
  text={hasContent(game, section.id) ? `Everything in it will move to ${trashDir(game)}. You can get it back from there.` : `Nothing was written here yet.${isBuiltIn(section.id) ? ` To add it again later, use Add page and the name "${SECTIONS.find(s => s.id === section.id).title}".` : ''}`} />;

export function SaveTemplate({ game, onClose }) {
  const { data: templates } = useLoad('/templates');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const exists = templates?.some(t => t.title.toLowerCase() === name.trim().toLowerCase());
  const save = async e => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    const ok = await attempt(() => api('POST', '/templates', { game: game.slug, title: name, replace: exists }));
    setBusy(false);
    if (ok) { toast('Template saved. Choose it when you create a new game.'); onClose(); }
  };
  return <Dialog title="Save template" className="small" onClose={onClose} footer={<button className="btn primary" form="save-template" disabled={busy || !name.trim()}>{exists ? 'Replace template' : 'Save'}</button>}>
    <form id="save-template" onSubmit={save}><label className="field"><span>Name</span>
      <input data-autofocus value={name} onChange={e => setName(e.target.value)} /></label></form>
    <p className="hint after">Saves the sections, the boxes on them and the board columns, so you can start other games with them. What you wrote or picked is not included.</p>
  </Dialog>;
}

