import { useState } from 'react';
import { api, attempt, link, toast, useDoc } from './lib.js';
import { Confirm, Dialog, DocNotices, Icon, SaveState, UndoRedo } from './ui.jsx';
import { Boxes } from './boxes.jsx';
import { parseBoxes, parseLabeled } from '../shared/boxes.js';
import { serializeBody } from '../shared/markdown.js';

const NAMES = { heading: 'Heading', text: 'Text', table: 'Table', pictures: 'Pictures', palette: 'Color palette', field: 'Field', select: 'Dropdown', container: 'Container' };
const inside = body => parseBoxes(body, 3).flat().map(b => (['field', 'select'].includes(b.type) && parseLabeled(b.md).label) || NAMES[b.type]).filter(Boolean).join(', ');
const nameOf = c => String(c.data.title || c.slug);

// The place where people make their own controls.
export function ControlsPage({ controls, slug }) {
  const { data: list, error, reload, setData } = controls;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  if (!list) return <main className="page narrow">{error && <p className="empty">{error.message}</p>}</main>;
  if (slug) {
    const control = list.find(c => c.slug === slug);
    return control ? <Editor key={slug} control={control} onSaved={d => setData(l => l.map(c => c.slug === slug ? { ...c, ...d } : c))} />
      : <main className="page narrow"><div className="empty"><p>This control does not exist any more.</p><a className="btn" href="#/controls">Back to controls</a></div></main>;
  }
  const remove = async () => {
    setRemoving(null);
    if (await attempt(() => api('DELETE', `/controls/${encodeURIComponent(removing.slug)}`))) toast('Control moved to the .trash folder');
    reload();
  };
  const create = <button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" />New control</button>;
  return <main className="page narrow">
    <div className="page-head"><h1>Controls</h1>{list.length > 0 && create}</div>
    {list.length ? <ul className="control-list">{list.map(c => <li key={c.slug}>
      <a href={link('controls', c.slug)}><b>{nameOf(c)}</b><small>{c.error ?? (inside(c.body) || 'Empty')}</small></a>
      <button className="icon-btn" aria-label={`Delete ${nameOf(c)}`} title="Delete control" onClick={() => setRemoving(c)}><Icon name="trash" /></button></li>)}</ul>
      : <div className="empty"><p>Combine boxes into a control of your own, such as a character with a text, a picture and a dropdown. You can then add it to any page.</p>{create}</div>}
    {adding && <NewControl onClose={() => setAdding(false)} onDone={async s => { await reload(); location.hash = link('controls', s); }} />}
    {removing && <Confirm title="Delete this control?" action="Delete control" onYes={remove} onClose={() => setRemoving(null)} text={`"${nameOf(removing)}" will move to the .trash folder. Pages where you already added it stay the same.`} />}
  </main>;
}

function NewControl({ onClose, onDone }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const create = async e => {
    e.preventDefault();
    if (busy || !title.trim()) return;
    setBusy(true);
    const c = await attempt(() => api('POST', '/controls', { title }));
    setBusy(false);
    if (c) onDone(c.slug);
  };
  return <Dialog title="New control" className="small" onClose={onClose} footer={<button className="btn primary" form="new-control" disabled={busy || !title.trim()}>Create</button>}>
    <form id="new-control" onSubmit={create}><label className="field"><span>Name</span><input data-autofocus value={title} onChange={e => setTitle(e.target.value)} /></label></form>
  </Dialog>;
}

function Editor({ control, onSaved }) {
  const doc = useDoc(`/controls/${encodeURIComponent(control.slug)}`, control, onSaved);
  return <main className="page narrow">
    <div className="page-head"><h1>Edit control</h1><div className="row"><SaveState status={doc.status} /><UndoRedo doc={doc} /><a className="btn" href="#/controls">Done</a></div></div>
    <DocNotices doc={doc} />
    <label className="field undoable"><span>Name</span><input value={doc.draft.data.title ?? ''} onChange={e => doc.setField('title', e.target.value)} /></label>
    <h3>Boxes</h3>
    <div className="flow undoable"><Boxes level={3} room={!doc.draft.data.own_boxes} value={serializeBody(doc.draft)} onChange={intro => doc.change(d => ({ data: { ...d.data, own_boxes: true }, intro, blocks: [] }))} label="this control" /></div>
    <p className="hint">Adding the control to a page adds a copy of these boxes. For a frame around them, use a Container. Copies already on your pages do not change. You add the pictures on the page.</p>
  </main>;
}
