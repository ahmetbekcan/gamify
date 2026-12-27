import { useState } from 'react';
import { api, attempt, gameUrl, link, toast, trashDir, useLoad } from './lib.js';
import { Area, Confirm, Dialog, Icon } from './ui.jsx';
import { columnFor, columnsOf, hasContent, isBuiltIn, isSpecial, isVisible, newColumnId, newSectionId } from '../shared/gdd.js';
import { parseBody, renameBlocks, serializeBody } from '../shared/markdown.js';

const swap = (list, a, b) => list.map((x, i) => i === a ? list[b] : i === b ? list[a] : x);
const Move = ({ name, first, last, disabled, onMove }) => <>
  <button className="icon-btn" disabled={disabled || first} aria-label={`Move ${name} up`} onClick={() => onMove(-1)}><Icon name="up" /></button>
  <button className="icon-btn" disabled={disabled || last} aria-label={`Move ${name} down`} onClick={() => onMove(1)}><Icon name="down" /></button></>;

export function EditSections({ game, template, saveTemplate, onClose }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = template.filter(s => isVisible(game, s)), rest = template.filter(s => !shown.includes(s));
  const save = async change => {
    if (busy) return false;
    setBusy(true);
    const ok = await saveTemplate(change);
    setBusy(false);
    return ok;
  };
  const show = (id, value) => save(l => l.map(s => s.id === id ? { ...s, show: value } : s));
  const go = id => { onClose(); location.hash = link('g', game.slug, id); };
  const move = (i, by) => {
    const a = shown[i].id, b = shown[i + by].id;
    save(l => swap(l, l.findIndex(s => s.id === a), l.findIndex(s => s.id === b)));
  };
  const create = async e => {
    e.preventDefault();
    const title = name.trim();
    if (!title) return;
    let id;
    if (await save((l, fresh) => [...l, { id: id = newSectionId(fresh, title), title, blurb: '', show: true, mode: 'page', questions: [] }])) go(id);
  };
  return <Dialog title="Edit sections" onClose={onClose}>
    <h3>Make your own</h3>
    <form className="row" onSubmit={create}><input data-autofocus value={name} onChange={e => setName(e.target.value)} aria-label="Name of the new section" placeholder="Multiplayer, Marketing, Budget..." />
      <button className="btn primary" disabled={busy || !name.trim()}>Create</button></form>
    {rest.length > 0 && <><h3>Add to this game</h3>
      <ul className="section-list">{rest.map(s => <li key={s.id}><button disabled={busy} onClick={async () => { if (await show(s.id, true)) go(s.id); }}>
        <b>{s.title}</b><span>{hasContent(game, s.id) ? 'Hidden. Your text is still here.' : s.blurb}</span></button></li>)}</ul></>}
    <h3>In this game</h3>
    <ul className="edit-list">{shown.map((s, i) => <li key={s.id}><span>{s.title}</span>
      {s.id !== 'overview' && <><Move name={s.title} first={i === 1} last={i === shown.length - 1} disabled={busy} onMove={by => move(i, by)} />
        <button className="btn quiet" disabled={busy} aria-label={`Hide ${s.title}`} onClick={() => show(s.id, false)}>Hide</button></>}</li>)}</ul>
    <SaveAsTemplate game={game} />
  </Dialog>;
}

function SaveAsTemplate({ game }) {
  const { data: templates, reload } = useLoad('/templates');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const exists = templates?.some(t => t.title.toLowerCase() === name.trim().toLowerCase());
  const save = async e => {
    e.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    if (await attempt(() => api('POST', '/templates', { game: game.slug, title: name, replace: exists }))) { toast('Template saved. Choose it when you create a new game.'); setName(''); }
    await reload();
    setBusy(false);
  };
  return <><h3>Use this setup for other games</h3>
    <form className="row" onSubmit={save}><input value={name} onChange={e => setName(e.target.value)} aria-label="Name of the template" placeholder="Puzzle game, Game jam..." />
      <button className="btn" disabled={busy || !name.trim()}>{exists ? 'Replace template' : 'Save as template'}</button></form>
    <p className="hint after">Saves the sections, questions and board columns. Your ideas are not included.</p></>;
}

const KINDS = [['', 'Normal'], ['done', 'Finished'], ['cut', 'Set aside']];
function Columns({ list, onChange, count }) {
  const edit = (i, patch) => onChange(list.map((c, n) => n === i ? { ...c, ...patch } : c));
  return <><h3>Board columns</h3>
    <ul className="edit-list">{list.map((c, i) => { const cards = count(c.id); return <li key={c.key} className="edit-c">
      <input value={c.title} onChange={e => edit(i, { title: e.target.value })} aria-label={`Column ${i + 1}`} placeholder="Column name" />
      <select value={c.kind ?? ''} onChange={e => edit(i, { kind: e.target.value })} aria-label={`Type of column ${i + 1}`}>{KINDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <Move name={`column ${i + 1}`} first={i === 0} last={i === list.length - 1} onMove={by => onChange(swap(list, i, i + by))} />
      <button className="icon-btn" disabled={cards > 0} title={cards ? 'Move its cards to another column first' : undefined} aria-label={`Remove column ${i + 1}`} onClick={() => onChange(list.filter((_, n) => n !== i))}><Icon name="close" /></button></li>; })}</ul>
    <button className="btn quiet" onClick={() => onChange([...list, { title: '', key: Math.random() }])}><Icon name="plus" />Add a column</button>
    <p className="hint">"Finished" cards fill the progress bar. "Set aside" cards are hidden and not counted. To remove a column, first move its cards to another one.</p></>;
}

export function Customize({ section, game, doc, saveTemplate, onClose }) {
  const [s, set] = useState(() => ({ title: section.title, blurb: section.blurb, mode: section.mode, questions: section.questions.map((q, key) => ({ ...q, was: q.q, key })) }));
  const isBoard = section.id === 'mechanics';
  const [cols, setCols] = useState(() => columnsOf(game).map(c => ({ ...c, key: c.id })));
  const count = (id, g = game) => id ? g.features.filter(f => columnFor(columnsOf(g), f.data.status).id === id).length : 0;
  const named = cols.filter(c => c.id || c.title.trim());
  const colProblem = isBoard && (named.some(c => !c.title.trim()) ? 'Every column needs a name.' : !named.some(c => c.kind !== 'cut') ? 'Keep at least one column that is not set aside.' : '');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const edit = (i, patch) => set({ ...s, questions: s.questions.map((q, n) => n === i ? { ...q, ...patch } : q) });
  const questions = s.questions.map(q => ({ ...q, q: q.q.replace(/^[#\s]+/, '').trim() })).filter(q => q.q);
  const twice = questions.find((q, i) => questions.some((x, n) => n < i && x.q === q.q));
  const patch = (p, extra) => saveTemplate(l => l.map(x => x.id === section.id ? { ...x, ...p } : x), extra);
  const saveColumns = fresh => {
    const lost = columnsOf(fresh).find(c => !named.some(n => n.id === c.id) && count(c.id, fresh) > 0);
    if (lost) throw new Error(`"${lost.title}" still has cards. Move them to another column first.`);
    const out = named.filter(c => c.id);
    return { columns: named.map(c => {
      const id = c.id ?? newColumnId(out, c.title);
      const column = { id, title: c.title.trim(), ...(c.kind ? { kind: c.kind } : {}) };
      if (!c.id) out.push(column);
      return column;
    }) };
  };

  const save = async () => {
    setBusy(true);
    // Answers move first. If that fails, the setup stays as it was and nothing is separated.
    const names = new Map(questions.filter(q => q.was && q.was !== q.q).map(q => [q.was, q.q]));
    if (doc && (names.size || s.mode !== section.mode)) {
      doc.change(d => { const p = parseBody(serializeBody(d)); return { intro: p.intro, blocks: renameBlocks(p.blocks, names) }; });
      await doc.flush();
      if (!doc.isSaved()) { toast('Your text could not be saved, so nothing was changed.', true); return setBusy(false); }
    }
    const ok = await patch({ title: s.title.trim(), blurb: s.blurb.trim(), mode: s.mode, questions: questions.map(({ was, key, ...q }) => q) }, isBoard ? saveColumns : undefined);
    setBusy(false);
    if (ok) onClose();
  };
  const leave = () => { onClose(); location.hash = link('g', game.slug); };
  const hide = async () => { setBusy(true); const ok = await patch({ show: false }); setBusy(false); if (ok) { toast('Hidden. Bring it back with Edit sections.'); leave(); } };
  const remove = async () => {
    await doc.flush();
    if (!await attempt(() => api('DELETE', gameUrl(game.slug, 'docs', section.id)))) return;
    leave();
    if (await saveTemplate(l => l.filter(x => x.id !== section.id))) toast(hasContent(game, section.id) ? `Section moved to ${trashDir(game)}` : 'Section deleted');
  };
  return <Dialog title="Customize section" onClose={onClose} footer={<>
    {!isBuiltIn(section.id) && <button className="btn quiet" disabled={busy} onClick={() => setConfirm(true)}><Icon name="trash" />Delete</button>}
    {section.id !== 'overview' && section.show !== false && <button className="btn quiet" disabled={busy} onClick={hide}>Hide</button>}
    <span className="grow" /><button className="btn primary" disabled={busy || !s.title.trim() || !!twice || !!colProblem} onClick={save}>Save</button></>}>
    <div className="stack">
      <label className="field"><span>Name</span><input data-autofocus value={s.title} onChange={e => set({ ...s, title: e.target.value })} /></label>
      <label className="field"><span>Description</span><Area value={s.blurb} onChange={v => set({ ...s, blurb: v.replace(/\n/g, ' ') })} placeholder="What belongs here? (optional)" /></label>
    </div>
    {isBoard && <><Columns list={cols} onChange={setCols} count={count} />{colProblem && <p className="hint" role="alert">{colProblem}</p>}</>}
    {!isSpecial(section.id) && <>
      <h3>How do you want to write here?</h3>
      <div className="choice">{[['questions', 'Guiding questions', 'A box for each question'], ['page', 'One free page', 'Just you and the text']].map(([m, a, b]) =>
        <button key={m} aria-pressed={s.mode === m} onClick={() => set({ ...s, mode: m })}><b>{a}</b><span>{b}</span></button>)}</div>
      {s.mode === 'questions' && <><h3>Questions</h3>
        <ul className="edit-list">{s.questions.map((q, i) => <li key={q.key} className="edit-q">
          <div><input value={q.q} onChange={e => edit(i, { q: e.target.value })} aria-label={`Question ${i + 1}`} placeholder="Question or heading" />
            <input value={q.hint} onChange={e => edit(i, { hint: e.target.value })} aria-label={`Hint for question ${i + 1}`} placeholder="Hint (optional)" /></div>
          <Move name={`question ${i + 1}`} first={i === 0} last={i === s.questions.length - 1} onMove={by => set({ ...s, questions: swap(s.questions, i, i + by) })} />
          <button className="icon-btn" aria-label={`Remove question ${i + 1}`} onClick={() => set({ ...s, questions: s.questions.filter((_, n) => n !== i) })}><Icon name="close" /></button></li>)}</ul>
        <button className="btn quiet" onClick={() => set({ ...s, questions: [...s.questions, { q: '', hint: '', key: Math.random() }] })}><Icon name="plus" />Add a question</button>
        <p className="hint">{twice ? `"${twice.q}" is there twice. Change one of them to save.` : 'If you remove a question you already answered, the answer stays on the page.'}</p></>}
    </>}
    {confirm && <Confirm title="Delete this section?" action="Delete section" onYes={remove} onClose={() => setConfirm(false)}
      text={hasContent(game, section.id) ? `Its text will move to ${trashDir(game)}. You can get it back from there.` : 'It has no text yet, so nothing will be lost.'} />}
  </Dialog>;
}
