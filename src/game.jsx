import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, attempt, coverUrl, gameUrl, link, toast, trashDir, useDoc, useLoad } from './lib.js';
import { Area, Confirm, Cover, Dialog, DocNotices, Icon, SaveState, Select, UndoRedo } from './ui.jsx';
import { DONE_WHEN, PRIORITY, asList, cardsOf, columnFor, columnsOf, docOf, findColumn, hasContent, newColumnId, templateOf } from '../shared/gdd.js';
import { getBlock, hasRoom, pageText, parseBody, parseChecklist, serializeBody, serializeChecklist, setBlock } from '../shared/markdown.js';
import { Boxes, Menu, Pictures } from './boxes.jsx';
import { Details } from './details.jsx';
import { AddSection, EditSections, SaveTemplate, swap } from './customize.jsx';

export function Game({ slug, section, feature, tick }) {
  const { data: game, error, reload, setData } = useLoad(gameUrl(slug));
  const [modal, setModal] = useState(null);
  const queue = useRef(Promise.resolve());
  const pictures = useMemo(() => ({ slug, prefix: '' }), [slug]);
  useEffect(() => { if (tick) reload(); }, [tick, reload]);
  const setDoc = useCallback((id, doc) => setData(g => ({ ...g, docs: { ...g.docs, [id]: doc } })), [setData]);
  const setFeature = useCallback((board, f) => setData(g => ({ ...g, boards: { ...g.boards, [board]: cardsOf(g, board).map(x => x.slug === f.slug ? f : x) } })), [setData]);

  if (!game) return <main className="page">{error && <div className="empty"><p>{error.message}</p><a className="btn" href="#/">Back to your games</a></div>}</main>;

  const meta = game.docs.game.data, template = templateOf(game);
  // A game opens on its first section.
  const known = template.find(s => s.id === section) ?? (section ? undefined : template[0]);
  // Changes how this game is organized. Always starts from the file, so outside edits are kept.
  // Changes wait for each other, so quick ones are never lost.
  const saveTemplate = change => queue.current = queue.current.then(() => attempt(async () => {
    const fresh = await api('GET', gameUrl(slug)), doc = fresh.docs.template;
    await api('PUT', gameUrl(slug, 'docs', 'template'), { ...doc, data: { ...doc.data, sections: change(templateOf(fresh), fresh) } });
    await reload();
    return true;
  }));
  const copyPath = async () => {
    try { await navigator.clipboard.writeText(game.path); toast('Path copied'); }
    catch { toast(`The browser blocked copying. The path is ${game.path}`, true); }
  };
  const props = { game, setDoc, setFeature, reload, saveTemplate, open: feature };

  return (
    <Pictures.Provider value={pictures}><div className="game">
      <aside className="side">
        <div className="side-head"><button className="cover-btn" aria-label="Edit details" title="Edit details" onClick={() => setModal({ type: 'details' })}>
          <Cover slug={slug} src={coverUrl(slug, meta.cover)} /><span><Icon name="edit" /></span></button><div className="row"><strong>{meta.title || 'Untitled'}</strong>
          <button className="icon-btn" aria-label="Edit sections" title="Edit sections" onClick={() => setModal({ type: 'sections' })}><Icon name="edit" /></button></div></div>
        <nav aria-label="Sections">
          {template.map(s => <a key={s.id} href={link('g', slug, s.id)} aria-current={s === known ? 'page' : undefined}>
            {s.title}{hasContent(game, s.id) && <i title="Has content" />}</a>)}
          {game.docs.game.error && <p className="side-note" role="alert">{game.docs.game.error}. Fix the file in a text editor.</p>}
          {game.docs.template.error && <p className="side-note" role="alert">{game.docs.template.error}. The standard sections are shown until it is fixed.</p>}
        </nav>
        <div className="side-add"><button className="btn quiet" onClick={() => setModal({ type: 'add' })}><Icon name="plus" />Add page</button>
          <button className="btn quiet" onClick={() => setModal({ type: 'add', board: true })}><Icon name="plus" />Add board</button></div>
        <div className="side-foot"><button className="btn" title={game.path} onClick={copyPath}><Icon name="folder" />Copy project path</button>
          <button className="btn quiet" onClick={() => setModal({ type: 'template' })}><Icon name="save" />Save template</button></div>
      </aside>
      {known ? <Section key={known.id} section={known} {...props} />
        : <main className="content"><p className="empty">{template.length ? 'This section does not exist any more.' : 'This game has no sections. Add a page or a board to start.'}</p></main>}
      {modal?.type === 'sections' && <EditSections game={game} template={template} current={known?.id} saveTemplate={saveTemplate} onClose={() => setModal(null)} />}
      {modal?.type === 'add' && <AddSection game={game} board={modal.board} saveTemplate={saveTemplate} onClose={() => setModal(null)} />}
      {modal?.type === 'details' && <Details slug={slug} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
      {modal?.type === 'template' && <SaveTemplate game={game} onClose={() => setModal(null)} />}
    </div></Pictures.Provider>
  );
}

// The title and description are edited where they stand.
function Head({ section, saveTemplate, doc }) {
  const save = patch => saveTemplate(l => l.map(s => s.id === section.id ? { ...s, ...patch } : s));
  return <div className="section-head"><h1><InPlace value={section.title} onSave={title => save({ title })} label="Section name" className="title" /></h1>
    <div className="row">{doc && <><SaveState status={doc.status} /><UndoRedo doc={doc} /></>}</div>
    {section.blurb && <InPlace empty value={section.blurb} onSave={blurb => save({ blurb })} label="Description" className="blurb" />}</div>;
}

// Every section is the same: a page of boxes, and a board when it has one.
function Section({ section, game, setDoc, saveTemplate, ...boardProps }) {
  const doc = useDoc(gameUrl(game.slug, 'docs', section.id), docOf(game, section.id), d => setDoc(section.id, d));
  const { draft, change } = doc;
  const write = intro => change(d => ({ intro, blocks: [], data: { ...d.data, own_boxes: true } }));
  return (
    <main className={`content ${section.board ? 'wide-content' : ''}`}>
      <Head section={section} saveTemplate={saveTemplate} doc={doc} />
      <DocNotices doc={doc} />
      <div className="flow undoable"><Boxes room={hasRoom(draft, section.start)} value={pageText(draft, section)} onChange={write} label={section.title} /></div>
      {section.board && <Board {...boardProps} section={section} game={game} saveTemplate={saveTemplate} />}
    </main>
  );
}

const COLORS = ['idea', 'planned', 'building', 'extra-1', 'extra-2'];
const colorOf = (columns, c) => `var(--${c.kind ?? COLORS[columns.filter(x => !x.kind).indexOf(c) % COLORS.length]})`;
const checks = f => parseChecklist(getBlock(parseBody(f.body).blocks, DONE_WHEN)).items.filter(i => i.text.trim());

// A name that is edited where it stands. An empty one goes back to what it was.
function InPlace({ value, onSave, label, className, empty }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const done = () => { const t = text.trim(); if (!t && !empty) setText(value); else if (t !== value) onSave(t); };
  return <Area className={`in-place ${className}`} value={text} aria-label={label} onChange={v => setText(v.replace(/\s*\n\s*/g, ' '))} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.target.blur(); } }} />;
}

function Board({ section, game, setFeature, reload, saveTemplate, open }) {
  const board = section.id, cards = cardsOf(game, board), url = (...rest) => gameUrl(game.slug, 'boards', board, ...rest);
  const [adding, setAdding] = useState(null);
  const [name, setName] = useState('');
  const [over, setOver] = useState(null);
  const columns = columnsOf(game, board), statusOf = f => columnFor(columns, f.data.status).id;
  const [column, setColumn] = useState(null);
  // Changes the columns, starting from the file. What would lose cards or leave no column is refused.
  const saveColumns = change => {
    const next = fresh => {
      const list = change(columnsOf(fresh, board), id => cardsOf(fresh, board).filter(f => columnFor(columnsOf(fresh, board), f.data.status).id === id).length);
      if (!list.some(c => c.kind !== 'cut')) throw new Error('Keep at least one column that counts.');
      return list;
    };
    return saveTemplate((l, fresh) => l.map(s => s.id === board ? { ...s, columns: next(fresh) } : s));
  };
  const edit = (id, patch) => saveColumns(l => l.map(c => c.id === id ? Object.fromEntries(Object.entries({ ...c, ...patch }).filter(([, v]) => v)) : c));
  const shift = (id, by) => saveColumns(l => { const i = l.findIndex(c => c.id === id), n = i + by; return i < 0 || !l[n] ? l : swap(l, i, n); });
  const drop = c => saveColumns((l, count) => {
    if (count(c.id)) throw new Error(`"${c.title}" still has cards. Move them to another column first.`);
    return l.filter(x => x.id !== c.id);
  });
  const addColumn = async e => {
    e.preventDefault();
    const title = column.trim();
    setColumn(null);
    if (title) await saveColumns(l => [...l, { id: newColumnId(l, title), title }]);
  };
  const menuOf = (c, i) => [
    ...(i > 0 ? [['Move left', () => shift(c.id, -1)]] : []), ...(i < columns.length - 1 ? [['Move right', () => shift(c.id, 1)]] : []),
    c.kind === 'done' ? ['Do not count as finished', () => edit(c.id, { kind: undefined })] : ['Count as finished', () => edit(c.id, { kind: 'done' })],
    c.kind === 'cut' ? ['Count again', () => edit(c.id, { kind: undefined })] : ['Do not count', () => edit(c.id, { kind: 'cut' })],
    ['Delete column', () => drop(c)],
  ];
  const active = open && cards.find(f => f.slug === open);
  const move = async (slug, status) => {
    const f = cards.find(x => x.slug === slug);
    if (!f || statusOf(f) === status) return;
    const next = { ...f, data: { ...f.data, status } };
    setFeature(board, next);
    try { setFeature(board, await api('PUT', url(slug), next)); }
    catch (e) { toast(e.message, true); reload(); }
  };
  const add = async (e, status) => {
    e.preventDefault();
    if (!name.trim()) return setAdding(null);
    const title = name;
    setName('');
    if (!await attempt(() => api('POST', url(), { title, status }))) setName(title);
    reload();
  };
  const back = () => { location.hash = link('g', game.slug, board); };
  return (
    <>
      <div className="board" style={{ gridTemplateColumns: `repeat(${columns.length},minmax(200px,1fr)) ${column === null ? '34px' : '200px'}` }}>{columns.map(column => {
        const status = column.id;
        const list = cards.filter(f => statusOf(f) === status)
          .sort((a, b) => PRIORITY.indexOf(a.data.priority) - PRIORITY.indexOf(b.data.priority) || String(a.data.title).localeCompare(String(b.data.title)));
        return <section key={status} className={`col ${status} ${over === status ? 'over' : ''}`} style={{ '--c': colorOf(columns, column) }} aria-label={column.title}
          onDragOver={e => { e.preventDefault(); setOver(status); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
          onDrop={e => { e.preventDefault(); setOver(null); move(e.dataTransfer.getData('text/plain'), status); }}>
          <h2><InPlace value={column.title} onSave={title => edit(status, { title })} label={`Name of column ${column.title}`} className="column" /><span>{list.length}</span>
            <Menu label={`Change column ${column.title}`} icon="more" items={menuOf(column, columns.indexOf(column))} /></h2>
          {list.map(f => { const c = checks(f); return (
            <a key={f.slug} className="card" href={link('g', game.slug, board, f.slug)} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', f.slug); e.dataTransfer.effectAllowed = 'move'; }}>
              <b>{f.data.title || f.slug}</b>
              <small>{f.data.priority === 'high' && <em>High priority</em>}{c.length > 0 && <span>{c.filter(i => i.done).length}/{c.length} checks</span>}</small></a>); })}
          {adding === status ? <form onSubmit={e => add(e, status)}><input autoFocus value={name} onChange={e => setName(e.target.value)} aria-label="Name of the new card"
              onKeyDown={e => { if (e.key === 'Escape') { setAdding(null); setName(''); } }} onBlur={() => { if (!name.trim()) setAdding(null); }} /></form>
            : <button className="btn quiet" onClick={() => { setName(''); setAdding(status); }}><Icon name="plus" />Add</button>}
        </section>; })}
        {column === null ? <button className="icon-btn" aria-label="Add column" title="Add column" onClick={() => setColumn('')}><Icon name="plus" /></button>
          : <form onSubmit={addColumn}><input autoFocus value={column} onChange={e => setColumn(e.target.value)} aria-label="Name of the new column" onKeyDown={e => { if (e.key === 'Escape') setColumn(null); }} onBlur={() => { if (!column.trim()) setColumn(null); }} /></form>}</div>
      {active && <Feature key={active.slug} feature={active} game={game} board={board} setFeature={setFeature} reload={reload} onClose={back} />}
      {open && !active && <Dialog title="Not found" className="small" onClose={back}><p>This card does not exist any more.</p></Dialog>}
    </>
  );
}

function Feature({ feature, game, board, setFeature, reload, onClose }) {
  const url = gameUrl(game.slug, 'boards', board, feature.slug), columns = columnsOf(game, board);
  const doc = useDoc(url, feature, f => setFeature(board, f));
  const pictures = useMemo(() => ({ slug: game.slug, prefix: '../../' }), [game.slug]);
  const [confirm, setConfirm] = useState(false);
  const list = useRef(null);
  const { data, intro, blocks } = doc.draft;
  // The checks have their own list below the text.
  const check = blocks.find(b => b.heading === DONE_WHEN);
  const done = parseChecklist(getBlock(blocks, DONE_WHEN));
  const setDone = items => doc.change(d => ({ blocks: setBlock(d.blocks, DONE_WHEN, serializeChecklist({ items, rest: done.rest })) }));
  const addCheck = () => { setDone([...done.items, { done: false, text: '' }]); setTimeout(() => list.current?.querySelector('li:last-child input:not([type])')?.focus()); };
  const deps = asList(data.depends_on), others = cardsOf(game, board).filter(f => f.slug !== feature.slug);
  const close = () => { doc.flush(); onClose(); };
  const remove = async () => {
    await doc.flush();
    if (await attempt(() => api('DELETE', url))) { toast(`Card moved to ${trashDir(game)}`); onClose(); reload(); }
  };
  return <Pictures.Provider value={pictures}><Dialog title={String(data.title || feature.slug)} onClose={close} className="drawer" footer={<>
    <button className="btn quiet" onClick={() => setConfirm(true)}><Icon name="trash" />Delete</button><span className="grow" /><SaveState status={doc.status} /><UndoRedo doc={doc} /></>}>
    <DocNotices doc={doc} /><div className="undoable">
    <div className="facts">
      <label className="field full"><span>Name</span><input value={data.title ?? ''} onChange={e => doc.setField('title', e.target.value)} /></label>
      <Select label="Status" value={findColumn(columns, data.status)?.id ?? data.status ?? ''} options={columns} onChange={v => doc.setField('status', v)} />
      <Select label="Priority" value={data.priority ?? ''} options={PRIORITY} onChange={v => doc.setField('priority', v)} />
    </div>
    <section className="question"><h2>Description</h2><Boxes room={!data.own_boxes} value={serializeBody({ intro, blocks: blocks.filter(b => b !== check) })} onChange={v => doc.change(d => ({ data: { ...d.data, own_boxes: true }, intro: v, blocks: d.blocks.filter(b => b.heading === DONE_WHEN).slice(0, 1) }))} label="Description" /></section>
    <section className="question"><h2>Done when</h2>      <ul className="checks" ref={list}>{done.items.map((c, i) => <li key={i}>
        <input type="checkbox" checked={c.done} aria-label={c.text || 'Check'} onChange={e => setDone(done.items.map((x, n) => n === i ? { ...x, done: e.target.checked } : x))} />
        <input value={c.text} aria-label={`Check ${i + 1}`} onChange={e => setDone(done.items.map((x, n) => n === i ? { ...x, text: e.target.value } : x))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCheck(); } }} />
        <button className="icon-btn" aria-label={`Remove check ${i + 1}`} onClick={() => setDone(done.items.filter((_, n) => n !== i))}><Icon name="close" /></button></li>)}</ul>
      <button className="btn quiet" onClick={addCheck}><Icon name="plus" />Add a check</button></section>
    {others.length > 0 && <section className="question"><h2>Needs these first</h2><div className="chips">{others.map(f => { const on = deps.includes(f.slug);
      return <button key={f.slug} aria-pressed={on} onClick={() => doc.setField('depends_on', on ? deps.filter(d => d !== f.slug) : [...deps, f.slug])}>{f.data.title || f.slug}</button>; })}</div></section>}
    </div>{confirm && <Confirm title="Delete this card?" action="Delete card" onYes={remove} onClose={() => setConfirm(false)} text={`It will move to ${trashDir(game)}. You can get it back from there.`} />}
  </Dialog></Pictures.Provider>;
}
