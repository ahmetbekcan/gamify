import { useCallback, useEffect, useRef, useState } from 'react';
import { api, attempt, gameUrl, imageUrl, link, toast, trashDir, useDoc, useLoad } from './lib.js';
import { Area, Confirm, Cover, Dialog, DocNotices, Icon, SaveState, Select } from './ui.jsx';
import { DONE_WHEN, FEATURE_STATUS, GAME_STATUS, PRIORITY, SECTIONS, asList, hasContent, visibleSections } from '../shared/gdd.js';
import { getBlock, parseBody, parseChecklist, serializeBody, serializeChecklist, setBlock } from '../shared/markdown.js';
import { buildContext, contextParts } from '../shared/context.js';

export function Game({ slug, section, feature, tick }) {
  const { data: game, error, reload, setData } = useLoad(gameUrl(slug));
  const [modal, setModal] = useState(null);
  useEffect(() => { if (tick) reload(); }, [tick, reload]);
  const setDoc = useCallback((id, doc) => setData(g => ({ ...g, docs: { ...g.docs, [id]: doc } })), [setData]);
  const setFeature = useCallback(f => setData(g => ({ ...g, features: g.features.map(x => x.slug === f.slug ? f : x) })), [setData]);

  // Edits the fields of game.md from outside its own editor.
  const saveGame = fields => attempt(async () => {
    const fresh = await api('GET', gameUrl(slug));
    const doc = fresh.docs.game;
    setDoc('game', await api('PUT', gameUrl(slug, 'docs', 'game'), { ...doc, data: { ...doc.data, ...fields } }));
    return true;
  });
  if (!game) return <main className="page">{error && <div className="empty"><p>{error.message}</p><a className="btn" href="#/">Back to your games</a></div>}</main>;

  const meta = game.docs.game.data, shown = visibleSections(game);
  const hidden = SECTIONS.filter(s => !shown.includes(s));
  const known = SECTIONS.find(s => s.id === section);
  const toggle = async (id, on) => {
    const list = asList(meta.sections).filter(s => s !== id);
    if (await saveGame({ sections: on ? [...list, id] : list })) { setModal(null); location.hash = link('g', slug, on ? id : 'overview'); }
  };
  const props = { game, setDoc, setFeature, reload, saveGame, openContext: f => setModal({ type: 'context', feature: f }) };

  return (
    <div className="game">
      <aside className="side">
        <div className="side-head"><Cover slug={slug} src={meta.cover && imageUrl(slug, meta.cover)} /><strong>{meta.title || slug}</strong></div>
        <nav aria-label="Sections">
          {shown.map(s => <a key={s.id} href={link('g', slug, s.id)} aria-current={s.id === section ? 'page' : undefined}>
            {s.title}{hasContent(game, s.id) && <i title="Has content" />}</a>)}
          <a href={link('g', slug, 'decisions')} aria-current={section === 'decisions' ? 'page' : undefined}>Decisions{game.docs.decisions.body && <i title="Has content" />}</a>
          {hidden.length > 0 && <button className="btn quiet" onClick={() => setModal({ type: 'sections' })}><Icon name="plus" />Add a section</button>}
        </nav>
        <button className="btn ai" onClick={() => setModal({ type: 'context' })}><Icon name="copy" />Copy for AI</button>
      </aside>
      {section === 'mechanics' ? <Mechanics {...props} open={feature} />
        : section === 'decisions' ? <Decisions key="decisions" {...props} />
        : known ? <Section key={section} section={known} {...props}
            canHide={!known.always && !hasContent(game, section) && asList(meta.sections).includes(section)} onHide={() => toggle(section, false)} />
        : <main className="content"><p className="empty">This section does not exist.</p></main>}
      {modal?.type === 'sections' && <Dialog title="Add a section" onClose={() => setModal(null)}>
        <ul className="section-list">{hidden.map(s => <li key={s.id}><button onClick={() => toggle(s.id, true)}><b>{s.title}</b><span>{s.blurb}</span></button></li>)}</ul></Dialog>}
      {modal?.type === 'context' && <ContextDialog game={game} feature={modal.feature} onClose={() => setModal(null)} />}
    </div>
  );
}

function Questions({ doc, questions }) {
  const { draft, change } = doc;
  const names = questions.map(q => q.q);
  const set = (heading, body) => change(d => ({ blocks: setBlock(d.blocks, heading, body, names) }));
  const extras = draft.blocks.map((b, i) => ({ ...b, i })).filter(b => !names.includes(b.heading));
  return <>
    {draft.intro && <section className="question"><h2>Notes</h2><Area value={draft.intro} onChange={intro => change(() => ({ intro }))} aria-label="Notes" /></section>}
    <div className="questions">{questions.map(({ q, hint, half }) => (
      <section key={q} className={`question ${half ? 'half' : ''}`}><h2>{q}</h2>
        <Area value={getBlock(draft.blocks, q)} onChange={v => set(q, v)} placeholder={hint} aria-label={q} /></section>))}</div>
    <Extras blocks={extras} change={change} />
  </>;
}

function Extras({ blocks, change, addLabel = 'Add your own heading' }) {
  const edit = (i, patch) => change(d => ({ blocks: d.blocks.map((b, n) => n === i ? { ...b, ...patch } : b) }));
  return <>
    {blocks.map(b => <section key={b.i} className="question extra">
      <div className="row"><input className="heading" value={b.heading} onChange={e => edit(b.i, { heading: e.target.value })} aria-label="Heading" />
        <button className="icon-btn" aria-label={`Delete "${b.heading}"`} onClick={() => change(d => ({ blocks: d.blocks.filter((_, n) => n !== b.i) }))}><Icon name="trash" /></button></div>
      <Area value={b.body} onChange={body => edit(b.i, { body })} aria-label={b.heading} placeholder="Write here" /></section>)}
    {addLabel && <button className="btn quiet" onClick={() => change(d => ({ blocks: [...d.blocks, { heading: 'New heading', body: '' }] }))}><Icon name="plus" />{addLabel}</button>}
  </>;
}

function Section({ section, game, setDoc, reload, saveGame, canHide, onHide }) {
  const id = section.id === 'overview' ? 'game' : section.id;
  const doc = useDoc(gameUrl(game.slug, 'docs', id), game.docs[id], d => setDoc(id, d));
  const [confirm, setConfirm] = useState(false);
  const field = (k, label, placeholder) => <label className="field"><span>{label}</span>
    <input value={doc.draft.data[k] ?? ''} placeholder={placeholder} onChange={e => doc.setField(k, e.target.value)} /></label>;
  const remove = async () => {
    await doc.flush();
    if (await attempt(() => api('DELETE', gameUrl(game.slug)))) { toast(`Game moved to ${trashDir(game)}`); location.hash = '#/'; }
  };
  return (
    <main className="content">
      <div className="section-head"><h1>{section.title}</h1><SaveState status={doc.status} /><p>{section.blurb}</p></div>
      <DocNotices doc={doc} />
      {id === 'game' && <div className="facts">
        {field('title', 'Name')}
        <Select label="Status" value={doc.draft.data.status ?? ''} options={GAME_STATUS} onChange={v => doc.setField('status', v)} />
        <label className="field full"><span>The idea in one sentence</span><Area value={String(doc.draft.data.pitch ?? '')} onChange={v => doc.setField('pitch', v)} placeholder="You are a ... who has to ..., but ..." /></label>
        {field('genre', 'Genre', 'Puzzle, roguelike, farming...')}
        {field('platform', 'Platform', 'PC, mobile, web, console')}
      </div>}
      {id === 'art-direction' && <Art game={game} doc={doc} reload={reload} saveGame={saveGame} />}
      <Questions doc={doc} questions={section.questions} />
      {(canHide || id === 'game') && <div className="danger-zone">
        {canHide && <button className="btn quiet" onClick={onHide}>Hide this section</button>}
        {id === 'game' && <button className="btn quiet" onClick={() => setConfirm(true)}><Icon name="trash" />Delete this game</button>}</div>}
      {confirm && <Confirm title="Delete this game?" action="Delete game" onYes={remove} onClose={() => setConfirm(false)}
        text={`"${game.docs.game.data.title || game.slug}" and everything in it will move to ${trashDir(game)}. You can get it back from there.`} />}
    </main>
  );
}

function Art({ game, doc, reload, saveGame }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const palette = asList(doc.draft.data.palette).filter(c => c && typeof c === 'object');
  const notes = doc.draft.data.image_notes ?? {};
  const cover = game.docs.game.data.cover;
  const setColor = (i, patch) => doc.setField('palette', palette.map((c, n) => n === i ? { ...c, ...patch } : c));
  const upload = async files => {
    const list = [...files].filter(f => f.type.startsWith('image/'));
    if (!list.length) return;
    setBusy(true);
    for (const f of list) await attempt(() => api('POST', `${gameUrl(game.slug, 'images')}?name=${encodeURIComponent(f.name)}`, f, { 'Content-Type': f.type }));
    await reload();
    setBusy(false);
  };
  const latest = useRef(upload);
  latest.current = upload;
  useEffect(() => {
    const paste = e => { if (e.clipboardData?.files.length && !document.querySelector('dialog[open]')) { e.preventDefault(); latest.current(e.clipboardData.files); } };
    addEventListener('paste', paste);
    return () => removeEventListener('paste', paste);
  }, []);
  const remove = async name => {
    if (!await attempt(() => api('DELETE', gameUrl(game.slug, 'images', name)))) return;
    if (notes[name]) { const { [name]: _, ...rest } = notes; doc.setField('image_notes', rest); }
    if (cover === name) await saveGame({ cover: '' });
    toast(`Image moved to ${trashDir(game)}`);
    reload();
  };
  return <>
    <section className="question"><h2>Mood board</h2>
      <div className={`mood ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}>
        {game.images.map(name => <figure key={name}>
          <img src={imageUrl(game.slug, name)} alt={notes[name] || name} loading="lazy" />
          <input value={notes[name] ?? ''} onChange={e => doc.setField('image_notes', { ...notes, [name]: e.target.value })} aria-label={`Note for ${name}`} placeholder="What do you like here?" />
          <div className="row"><button className="btn quiet" disabled={cover === name} onClick={() => saveGame({ cover: name })}>{cover === name ? 'Game cover' : 'Use as cover'}</button>
            <span className="grow" /><button className="icon-btn" aria-label={`Delete ${name}`} onClick={() => remove(name)}><Icon name="trash" /></button></div>
        </figure>)}
        <button className="drop" onClick={() => input.current.click()} disabled={busy}><Icon name="image" /><b>{busy ? 'Adding...' : 'Add images'}</b><span>Click, drop or paste</span></button>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" multiple hidden onChange={e => { upload(e.target.files); e.target.value = ''; }} />
      </div></section>
    <section className="question"><h2>Color palette</h2><div className="palette">
      {palette.map((c, i) => <div key={i} className="swatch">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : '#000000'} onChange={e => setColor(i, { hex: e.target.value })} aria-label={`Color ${i + 1}`} />
        <input value={c.name ?? ''} onChange={e => setColor(i, { name: e.target.value })} placeholder="Used for..." aria-label={`Use of color ${i + 1}`} />
        <div className="row"><code>{String(c.hex ?? '')}</code><span className="grow" /><button className="icon-btn" aria-label={`Remove color ${i + 1}`} onClick={() => doc.setField('palette', palette.filter((_, n) => n !== i))}><Icon name="close" /></button></div>
      </div>)}
      <button className="drop" onClick={() => doc.setField('palette', [...palette, { hex: ['#ff8f6b', '#2f4858', '#f6d186', '#86bbd8', '#33658a'][palette.length % 5], name: '' }])}><Icon name="plus" /><b>Add color</b></button>
    </div></section>
  </>;
}

function Decisions({ game, setDoc }) {
  const doc = useDoc(gameUrl(game.slug, 'docs', 'decisions'), game.docs.decisions, d => setDoc('decisions', d));
  const [text, setText] = useState('');
  const add = e => {
    e.preventDefault();
    if (!text.trim()) return;
    const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    doc.change(s => ({ blocks: [{ heading: `${date}: ${text.trim()}`, body: '' }, ...s.blocks] }));
    setText('');
  };
  return (
    <main className="content">
      <div className="section-head"><h1>Decisions</h1><SaveState status={doc.status} /><p>What you decided and why. AI tools get this list too, so they stop suggesting things you already ruled out.</p></div>
      <DocNotices doc={doc} />
      <form className="row add" onSubmit={add}><input value={text} onChange={e => setText(e.target.value)} aria-label="New decision" placeholder="Example: no multiplayer" /><button className="btn primary" disabled={!text.trim()}>Add decision</button></form>
      {doc.draft.intro && <section className="question"><Area value={doc.draft.intro} onChange={intro => doc.change(() => ({ intro }))} aria-label="Notes" /></section>}
      <Extras blocks={doc.draft.blocks.map((b, i) => ({ ...b, i }))} change={doc.change} addLabel={null} />
    </main>
  );
}

const COLUMN = { idea: 'Idea', planned: 'Planned', building: 'Building', done: 'Done', cut: 'Cut' };
const statusOf = f => FEATURE_STATUS.includes(f.data.status) ? f.data.status : 'idea';
const checks = f => parseChecklist(getBlock(parseBody(f.body).blocks, DONE_WHEN)).items.filter(i => i.text.trim());

function Mechanics({ game, setFeature, reload, open, openContext }) {
  const [adding, setAdding] = useState(null);
  const [name, setName] = useState('');
  const [over, setOver] = useState(null);
  const [cut, setCut] = useState(false);
  const cutCount = game.features.filter(f => statusOf(f) === 'cut').length;
  const active = open && game.features.find(f => f.slug === open);
  const move = async (slug, status) => {
    const f = game.features.find(x => x.slug === slug);
    if (!f || statusOf(f) === status) return;
    const next = { ...f, data: { ...f.data, status } };
    setFeature(next);
    try { setFeature(await api('PUT', gameUrl(game.slug, 'features', slug), next)); }
    catch (e) { toast(e.message, true); reload(); }
  };
  const add = async (e, status) => {
    e.preventDefault();
    if (!name.trim()) return setAdding(null);
    const title = name;
    setName('');
    if (!await attempt(() => api('POST', gameUrl(game.slug, 'features'), { title, status }))) setName(title);
    reload();
  };
  const back = () => { location.hash = link('g', game.slug, 'mechanics'); };
  return (
    <main className="content wide-content">
      <div className="section-head"><h1>Mechanics</h1><p>{SECTIONS.find(s => s.id === 'mechanics').blurb}</p></div>
      <div className={`board ${cut ? 'five' : ''}`}>{FEATURE_STATUS.filter(s => s !== 'cut' || cut).map(status => {
        const list = game.features.filter(f => statusOf(f) === status)
          .sort((a, b) => PRIORITY.indexOf(a.data.priority) - PRIORITY.indexOf(b.data.priority) || String(a.data.title).localeCompare(String(b.data.title)));
        return <section key={status} className={`col ${status} ${over === status ? 'over' : ''}`} aria-label={COLUMN[status]}
          onDragOver={e => { e.preventDefault(); setOver(status); }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
          onDrop={e => { e.preventDefault(); setOver(null); move(e.dataTransfer.getData('text/plain'), status); }}>
          <h2>{COLUMN[status]}<span>{list.length}</span></h2>
          {list.map(f => { const c = checks(f); return (
            <a key={f.slug} className="card" href={link('g', game.slug, 'mechanics', f.slug)} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', f.slug); e.dataTransfer.effectAllowed = 'move'; }}>
              <b>{f.data.title || f.slug}</b>
              <small>{f.data.priority === 'high' && <em>High priority</em>}{c.length > 0 && <span>{c.filter(i => i.done).length}/{c.length} checks</span>}</small></a>); })}
          {adding === status ? <form onSubmit={e => add(e, status)}><input autoFocus value={name} onChange={e => setName(e.target.value)} aria-label="Name of the mechanic" placeholder="Name, then Enter"
              onKeyDown={e => { if (e.key === 'Escape') { setAdding(null); setName(''); } }} onBlur={() => { if (!name.trim()) setAdding(null); }} /></form>
            : <button className="btn quiet" onClick={() => { setName(''); setAdding(status); }}><Icon name="plus" />Add</button>}
        </section>; })}</div>
      {cutCount > 0 && <button className="btn quiet" onClick={() => setCut(!cut)}>{cut ? 'Hide' : 'Show'} cut features ({cutCount})</button>}
      {active && <Feature key={active.slug} feature={active} game={game} setFeature={setFeature} reload={reload} onClose={back} openContext={openContext} />}
      {open && !active && <Dialog title="Not found" className="small" onClose={back}><p>This feature does not exist any more.</p></Dialog>}
    </main>
  );
}

function Feature({ feature, game, setFeature, reload, onClose, openContext }) {
  const doc = useDoc(gameUrl(game.slug, 'features', feature.slug), feature, setFeature);
  const [confirm, setConfirm] = useState(false);
  const list = useRef(null);
  const { data, intro, blocks } = doc.draft;
  const done = parseChecklist(getBlock(blocks, DONE_WHEN));
  const setDone = items => doc.change(d => ({ blocks: setBlock(d.blocks, DONE_WHEN, serializeChecklist({ items, rest: done.rest }), [DONE_WHEN]) }));
  const addCheck = () => { setDone([...done.items, { done: false, text: '' }]); setTimeout(() => list.current?.querySelector('li:last-child input:not([type])')?.focus()); };
  const deps = asList(data.depends_on), others = game.features.filter(f => f.slug !== feature.slug);
  const close = () => { doc.flush(); onClose(); };
  const remove = async () => {
    await doc.flush();
    if (await attempt(() => api('DELETE', gameUrl(game.slug, 'features', feature.slug)))) { toast(`Feature moved to ${trashDir(game)}`); onClose(); reload(); }
  };
  return <Dialog title={String(data.title || feature.slug)} onClose={close} className="drawer" footer={<>
    <button className="btn quiet" onClick={() => setConfirm(true)}><Icon name="trash" />Delete</button><span className="grow" /><SaveState status={doc.status} />
    <button className="btn primary" onClick={async () => { await doc.flush(); openContext(feature.slug); }}><Icon name="copy" />Copy for AI</button></>}>
    <DocNotices doc={doc} />
    <div className="facts">
      <label className="field full"><span>Name</span><input value={data.title ?? ''} onChange={e => doc.setField('title', e.target.value)} /></label>
      <Select label="Status" value={data.status ?? ''} options={FEATURE_STATUS} onChange={v => doc.setField('status', v)} />
      <Select label="Priority" value={data.priority ?? ''} options={PRIORITY} onChange={v => doc.setField('priority', v)} />
    </div>
    <section className="question"><h2>How does it work?</h2><Area minRows={4} value={intro} onChange={v => doc.change(() => ({ intro: v }))} aria-label="How does it work?" placeholder="What the player does, what the game does back, and the rules in between." /></section>
    <section className="question"><h2>Done when</h2><p className="hint">Short checks that tell you, or an AI, that this feature is finished.</p>
      <ul className="checks" ref={list}>{done.items.map((c, i) => <li key={i}>
        <input type="checkbox" checked={c.done} aria-label={c.text || 'Check'} onChange={e => setDone(done.items.map((x, n) => n === i ? { ...x, done: e.target.checked } : x))} />
        <input value={c.text} aria-label={`Check ${i + 1}`} placeholder="Example: the line can be reeled in" onChange={e => setDone(done.items.map((x, n) => n === i ? { ...x, text: e.target.value } : x))}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCheck(); } }} />
        <button className="icon-btn" aria-label={`Remove check ${i + 1}`} onClick={() => setDone(done.items.filter((_, n) => n !== i))}><Icon name="close" /></button></li>)}</ul>
      <button className="btn quiet" onClick={addCheck}><Icon name="plus" />Add a check</button></section>
    {others.length > 0 && <section className="question"><h2>Needs these first</h2><div className="chips">{others.map(f => { const on = deps.includes(f.slug);
      return <button key={f.slug} aria-pressed={on} onClick={() => doc.setField('depends_on', on ? deps.filter(d => d !== f.slug) : [...deps, f.slug])}>{f.data.title || f.slug}</button>; })}</div></section>}
    <Extras blocks={blocks.map((b, i) => ({ ...b, i })).filter(b => b.heading !== DONE_WHEN)} change={doc.change} />
    {confirm && <Confirm title="Delete this feature?" action="Delete feature" onYes={remove} onClose={() => setConfirm(false)} text={`It will move to ${trashDir(game)}. You can get it back from there.`} />}
  </Dialog>;
}

function ContextDialog({ game, feature, onClose }) {
  const parts = contextParts(game, feature);
  const [picked, setPicked] = useState(() => parts.filter(p => p.on).map(p => p.id));
  const text = buildContext(game, feature, picked);
  const name = feature && (game.features.find(f => f.slug === feature)?.data.title || feature);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into your AI tool.'); onClose(); }
    catch { toast('The browser blocked copying. Select the text and press Ctrl+C.', true); }
  };
  return <Dialog title={feature ? `Copy "${name}" for AI` : 'Copy the whole game for AI'} onClose={onClose} className="large" footer={<>
    <span className="hint">About {Math.max(1, Math.round(text.length / 4)).toLocaleString()} tokens</span><span className="grow" /><button className="btn primary" onClick={copy}><Icon name="copy" />Copy</button></>}>
    {parts.length > 0 && <><p className="hint">Choose what to include. Less is often better.</p>
      <div className="chips">{parts.map(p => <button key={p.id} aria-pressed={picked.includes(p.id)} onClick={() => setPicked(l => l.includes(p.id) ? l.filter(x => x !== p.id) : [...l, p.id])}>{p.title}</button>)}</div></>}
    <pre tabIndex={0}>{text}</pre>
  </Dialog>;
}
