import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { api, attempt, gameUrl, imageUrl, toast } from './lib.js';
import { Area, Dialog, Icon } from './ui.jsx';
import { ChoiceSelect, ChoicesDialog } from './fields.jsx';
import { EMPTY_TABLE, MAX_BESIDE, headingText, insertBox, isBlankText, moveBox, parseBoxes, parseContainer, parseLabeled, parsePalette, parsePictures, removeBox, serializeBoxes, serializePalette, serializePictures, stepBox, withRoom, writeContainer, writeHeading, writeLabeled } from '../shared/boxes.js';
import { docToTable, docToText, tableExtensions, tableToDoc, textExtensions, textToDoc } from './textdoc.js';

// Which game's pictures to show, and how the file being edited reaches its images folder.
export const Pictures = createContext({ slug: '', prefix: '' });
// The controls people made themselves.
export const Controls = createContext([]);
export const PICTURE_TYPES = 'image/png,image/jpeg,image/webp,image/gif,image/avif';
export const COLORS = ['#ff8f6b', '#2f4858', '#f6d186', '#86bbd8', '#33658a'];

const localPicture = (slug, src) => {
  const m = /^(?:\.\.?\/)*images\/([^/]+)$/.exec(src);
  if (!m) return null;
  let name = m[1];
  try { name = decodeURIComponent(name); } catch { /* it was not encoded */ }
  return imageUrl(slug, name);
};
async function uploadPictures({ slug, prefix }, files) {
  const out = [];
  if (!slug) { toast('Add the control to a page first. The pictures go there.'); return out; }
  for (const f of [...files].filter(f => f.type.startsWith('image/'))) {
    const r = await attempt(() => api('POST', `${gameUrl(slug, 'images')}?name=${encodeURIComponent(f.name)}`, f, { 'Content-Type': f.type }));
    if (r) out.push({ src: `${prefix}images/${r.file}`, note: '', title: '' });
  }
  return out;
}
const hasPictures = d => [...(d?.items ?? [])].some(i => i.kind === 'file' && i.type.startsWith('image/'));

// A button that opens a short list of choices.
export function Menu({ label, icon, text, items, className = 'icon-btn', ...rest }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    ref.current.querySelector('.menu button')?.focus();
    const away = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    addEventListener('mousedown', away, true);
    return () => removeEventListener('mousedown', away, true);
  }, [open]);
  const key = e => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); ref.current.querySelector('button').focus(); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); const all = [...ref.current.querySelectorAll('.menu button')]; all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus(); }
  };
  return <span className={`menu-wrap ${open ? 'open' : ''}`} ref={ref} onKeyDown={key}>
    <button type="button" className={className} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} {...rest}><Icon name={icon} />{text}</button>
    {open && <span className="menu" role="menu">{items.map(([name, run, kind], i) => <button type="button" role="menuitem" key={i} className={kind} onClick={() => { setOpen(false); run(); }}>{name}</button>)}</span>}
  </span>;
}

let count = 0;
const adapt = (b, level) => b.type === 'heading' ? { ...b, md: writeHeading(headingText(b.md), level) } : b;
const make = (type, extra) => ({ id: ++count, type, md: '', ...extra });
const isHeading = row => row?.[0].type === 'heading';
const read = (md, level) => parseBoxes(md, level).map(r => r.map(b => ({ ...b, id: ++count })));
// `room` marks the text boxes a new page starts with. The first box added there takes their place.
const open = (md, level, room) => room ? withRoom(read(md, level), () => make('text', { room: true })) : read(md, level);
// After an undo or a change from outside, boxes that are still the same stay as they are, and a changed text is updated in place.
const reuse = (rows, old) => {
  const left = old.flat(), take = test => { const i = left.findIndex(test); return i < 0 ? null : left.splice(i, 1)[0]; };
  const same = new Map(rows.flat().map(b => [b, take(o => o.type === b.type && o.md.trim() === b.md)]));
  return rows.map(r => r.map(b => {
    const twin = same.get(b);
    if (twin) return { ...b, id: twin.id, again: twin.again };
    const changed = (b.type === 'text' || b.type === 'heading') && take(o => o.type === b.type);
    return changed ? { ...b, id: changed.id, again: ++count } : b;
  }));
};
let dragged = null; // the box being dragged: { owner, box, take }, where take removes it from where it was

// A whole page, headings included. `value` and `onChange` are Markdown.
// Headings are written with `level` signs. `room` is set for a page nobody edited yet. `container` is set for the boxes inside a container.
export function Boxes({ value, onChange, label, level = 2, container, room }) {
  const pictures = useContext(Pictures), controls = useContext(Controls);
  const [rows, setRows] = useState(() => open(value, level, room));
  const [over, setOver] = useState(null);
  const now = useRef({});
  Object.assign(now.current, { rows, onChange, pictures, room });
  const written = useRef(value), wasRoom = useRef(!!room), me = useRef({});
  useEffect(() => {
    if (value === written.current && !!room === wasRoom.current) return;
    written.current = value; wasRoom.current = !!room;
    setRows(now.current.rows = reuse(open(value, level, room), now.current.rows));
  }, [value, level, room]);

  const update = useCallback(next => {
    now.current.rows = next;
    setRows(now.current.rows);
    const md = serializeBoxes(next);
    // Deleting the box a new page starts with is a change too, although it was never in the file.
    if (md !== written.current || now.current.room) { written.current = md; wasRoom.current = false; now.current.onChange(md); }
  }, []);
  const setMd = useCallback((id, md) => update(now.current.rows.map(r => r.map(b => b.id === id ? { ...b, md, links: undefined } : b))), [update]);
  // Takes one or more rows. Boxes next to another one are always a single row.
  const place = (added, target, side) => {
    const all = now.current.rows, r = target ? all.findIndex(row => row.some(b => b.id === target)) : all.length - 1;
    if (side !== 'below') return update(added[0].reduceRight((rows, box) => insertBox(rows, box, target, side), all));
    // A heading leaves the first text box to the heading above.
    const replace = isBlankText(all[r]) && all[r][0].room && (!isHeading(added[0]) || all.length === 1), at = replace ? r : r + 1;
    update([...all.slice(0, at), ...added, ...all.slice(r + 1)]);
  };
  const remove = box => {
    const all = now.current.rows, below = all[all.findIndex(row => row.includes(box)) + 1];
    // The empty text box that came with a heading goes with it. Anything written stays.
    update(removeBox(box.type === 'heading' && isBlankText(below) ? removeBox(all, below[0].id) : all, box.id));
  };
  const own = md => read(md, 3).map(r => r.map(b => adapt(b, level)));
  const choices = (target, side = 'below') => {
    const one = (type, extra) => () => place([[make(type, { fresh: true, ...extra })]], target, side);
    const beside = side !== 'below' && now.current.rows.find(r => r.some(b => b.id === target)).length;
    // Next to another box there is only room for controls that are a single row.
    const mine = controls.filter(c => !c.error).map(c => [String(c.data.title || c.slug), own(c.body)]).filter(([, rows]) => !beside || (rows.length === 1 && rows[0].length + beside <= MAX_BESIDE));
    return [
      ...(beside ? [] : [['Heading', one('heading', { md: writeHeading('', level) })]]),
      ['Text', one('text')],
      ['Field', one('field', { md: writeLabeled({ label: '', value: '' }) })],
      ['Dropdown', one('select', { md: writeLabeled({ label: '', value: '', options: [] }) })],
      ['Checklist', one('text', { checklist: true })],
      ['Table', one('table', { md: EMPTY_TABLE })],
      ['Pictures', one('pictures')],
      ['Color palette', one('palette', { md: serializePalette([{ hex: COLORS[0], name: '' }]) })],
      ['Container', one('container', { md: writeContainer('') })],
      ...mine.map(([name, rows], i) => [name, () => place(rows, target, side), i ? '' : 'line']),
      ...(pictures.slug ? [['Make your own...', () => { location.hash = '#/controls'; }, mine.length ? 'dim' : 'line dim']] : []),
    ];
  };
  // Takes the frame away and leaves its boxes where it was.
  const unwrap = box => {
    const all = now.current.rows, r = all.findIndex(row => row.some(b => b.id === box.id)), others = all[r].filter(b => b.id !== box.id);
    update([...all.slice(0, r), ...(others.length ? [others] : []), ...own(parseContainer(box.md)), ...all.slice(r + 1)]);
  };
  const addFiles = useCallback(async (files, target) => {
    const added = await uploadPictures(now.current.pictures, files);
    if (added.length) update(insertBox(now.current.rows, make('pictures', { md: serializePictures(added) }), target, 'below'));
  }, [update]);

  const zone = (e, row) => {
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
    const room = row.length < MAX_BESIDE || row.includes(dragged.box);
    if (room && !isHeading(row) && dragged.box.type !== 'heading' && (x < .25 || x > .75)) return x < .5 ? 'left' : 'right';
    return e.clientY < r.top + r.height / 2 ? 'above' : 'below';
  };
  // The middle of a container belongs to the boxes inside it, its edge to the container.
  const inner = (e, box) => {
    if (box.type !== 'container' || dragged.box.id === box.id) return false;
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX > r.left + 14 && e.clientX < r.right - 14 && e.clientY > r.top + 14 && e.clientY < r.bottom - 14;
  };
  const dragOver = (e, box, row) => {
    if (dragged) {
      if (inner(e, box)) return setOver(null);
      e.preventDefault(); e.stopPropagation();
      const side = zone(e, row);
      setOver(o => o?.id === box.id && o.side === side ? o : { id: box.id, side });
    } else if (box.type !== 'container' && hasPictures(e.dataTransfer)) { e.preventDefault(); e.stopPropagation(); }
  };
  const drop = (e, box, row) => {
    setOver(null);
    if (dragged) {
      if (inner(e, box)) return;
      e.preventDefault(); e.stopPropagation();
      const side = zone(e, row), d = dragged;
      dragged = null;
      if (d.owner === me.current) return update(moveBox(now.current.rows, d.box.id, box.id, side));
      // From another container, or from the page into one.
      d.take();
      const moved = { ...adapt(d.box, level), id: ++count, fresh: false };
      if (side === 'below' || side === 'above') place([[moved]], box.id, side);
      else update(insertBox(now.current.rows, moved, box.id, side));
    } else if (!['pictures', 'container'].includes(box.type) && hasPictures(e.dataTransfer)) { e.preventDefault(); e.stopPropagation(); addFiles(e.dataTransfer.files, box.id); }
  };
  const single = rows.length === 1 && rows[0].length === 1;

  // Boxes are named after the heading above them.
  const groups = [];
  let group = { title: label, boxes: [] };
  for (const row of rows) { if (isHeading(row)) group = { title: headingText(row[0].md).trim() || 'Heading', boxes: [], last: row[0].id }; else { group.boxes.push(...row); group.last = row[0].id; } groups.push(group); }

  return <>
    <div className={`boxes ${single ? 'solo' : ''} ${rows.length ? '' : 'none'}`}
      onDragOver={e => { if (dragged && !rows.length) { e.preventDefault(); e.stopPropagation(); } }}
      onDrop={e => { if (dragged && !rows.length) { e.preventDefault(); e.stopPropagation(); const d = dragged; dragged = null; d.take(); update([[{ ...adapt(d.box, level), id: ++count, fresh: false }]]); } }}>{rows.map((row, r) => <div className="box-row" key={row[0].id} style={{ '--n': row.length }}>{row.map(box => {
      const { title: above, boxes, last } = groups[r], heading = box.type === 'heading';
      const name = boxes.length === 1 ? above : `${above}, box ${boxes.indexOf(box) + 1}`;
      const props = { box, label: name, level, onChange: md => setMd(box.id, md), onFiles: files => addFiles(files, box.id) };
      const Box = { heading: HeadingBox, text: TextBox, table: TableBox, pictures: PicturesBox, palette: PaletteBox, field: FieldBox, select: DropdownBox, container: ContainerBox }[box.type];
      return <div key={box.id} className={`box is-${box.type} ${over?.id === box.id ? `drop-${over.side}` : ''}`}
        onDragOverCapture={e => dragOver(e, box, row)} onDropCapture={e => drop(e, box, row)} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}>
        <Box {...props} />
        <div className="box-tools">
          {!heading && row.length < MAX_BESIDE && <Menu label="Add next to this" icon="beside" items={choices(box.id, 'right')} />}
          {(!single || box.type === 'container') && <Menu label="Move" icon="grip" draggable items={[['Move up', () => update(stepBox(now.current.rows, box.id, -1))], ['Move down', () => update(stepBox(now.current.rows, box.id, 1))], ...(box.type === 'container' ? [['Remove frame', () => unwrap(box)]] : [])]}
            onDragStart={e => { dragged = { owner: me.current, box, take: () => update(removeBox(now.current.rows, box.id)) }; e.dataTransfer.setData('application/x-gamify-box', '1'); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => { dragged = null; setOver(null); }} />}
          <button type="button" className="icon-btn" aria-label={heading ? 'Delete heading' : 'Delete box'} title={heading ? 'Delete heading' : 'Delete box'} onClick={() => remove(box)}><Icon name="trash" /></button>
        </div>
        {heading && <Menu label={`Add to ${above}`} icon="plus" items={choices(last)} />}
      </div>;
    })}</div>)}</div>
    <Menu className="btn quiet" label={`Add to ${container ? 'container' : label}`} text="Add" icon="plus" items={choices()} />
  </>;
}

function HeadingBox({ box, level, onChange }) {
  const text = headingText(box.md);
  // Enter goes on to the box below, if there is one.
  const key = e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); const next = e.target.closest('.box-row').nextElementSibling; if (next && !next.querySelector('.is-heading')) next.querySelector('.rich, input')?.focus(); } };
  return <h2><Area className={`heading ${text.trim() ? '' : 'blank'}`} autoFocus={box.fresh} value={text} onChange={v => onChange(writeHeading(v, level))} onKeyDown={key} aria-label="Heading" /></h2>;
}

// The name above a field. An empty one gets a border, so it can be found.
const Name = ({ value, onChange, autoFocus }) => <input className={`name ${value.trim() ? '' : 'blank'}`} aria-label="Name" autoFocus={autoFocus} value={value} onChange={e => onChange(e.target.value)} />;

function FieldBox({ box, onChange }) {
  const [f, setF] = useState(() => parseLabeled(box.md));
  const set = patch => { const next = { ...f, ...patch }; setF(next); onChange(writeLabeled(next)); };
  return <div className="labeled"><Name value={f.label} autoFocus={box.fresh && !f.label} onChange={label => set({ label })} />
    <Area value={f.value} onChange={v => set({ value: v.replace(/\s*\n\s*/g, ' ') })} aria-label={f.label.trim() || 'Field'} /></div>;
}

function DropdownBox({ box, onChange }) {
  const [f, setF] = useState(() => parseLabeled(box.md));
  // Without a name there is only the dropdown. The name can be added with the choices.
  const [naming, setNaming] = useState(false);
  // A new dropdown starts with its name and choices.
  const [editing, setEditing] = useState(() => !!box.fresh && !f.label && !f.options.length);
  const set = patch => { const next = { ...f, ...patch }; setF(next); onChange(writeLabeled(next)); };
  return <div className="labeled">{(f.label.trim() || naming) && <span onFocus={() => setNaming(true)} onBlur={() => setNaming(false)}><Name value={f.label} onChange={label => set({ label })} /></span>}
    <ChoiceSelect label={f.label.trim() || 'Dropdown'} value={f.value} options={f.options} onChange={value => set({ value })} onEdit={() => setEditing(true)} />
    {editing && <ChoicesDialog title="Dropdown" name={f.label} options={f.options} onClose={() => setEditing(false)} onSave={(label, options, now) => set({ label, options, value: now(f.value) })} />}</div>;
}

// A frame around other boxes.
function ContainerBox({ box, label, onChange }) {
  const [body, setBody] = useState(() => parseContainer(box.md));
  return <div className="container"><Boxes container level={3} label={label} value={body} onChange={md => { setBody(md); onChange(writeContainer(md)); }} /></div>;
}

const Tool = ({ label, on, onClick, children }) => <button type="button" className={`icon-btn ${on ? 'on' : ''}`} aria-label={label} title={label} aria-pressed={on}
  onMouseDown={e => e.preventDefault()} onClick={onClick}>{children}</button>;

const looksLikeMarkdown = /^\s*(#{1,6} |[-*+] |\d+[.)] |> |\|.*\||```)|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\n]+\)/m;

// The editor would swallow Escape, which should close the window the box is in.
const handleDOMEvents = { keydown: (view, e) => e.key === 'Escape' };

function TextBox({ box, label, onChange, onFiles }) {
  const { slug } = useContext(Pictures);
  const calls = useRef({});
  calls.current = { onChange, onFiles };
  const last = useRef(null);
  const [link, setLink] = useState(null);
  const editor = useEditor({
    extensions: textExtensions(src => localPicture(slug, src)),
    content: textToDoc(box.md, box.links),
    editorProps: {
      handleDOMEvents,
      attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': 'true', class: 'rich' },
      handlePaste: (view, e) => {
        const d = e.clipboardData;
        if (d.files.length && !d.types.includes('text/plain')) { e.preventDefault(); calls.current.onFiles(d.files); return true; }
        const text = d.getData('text/plain');
        if (d.types.includes('text/html') || !looksLikeMarkdown.test(text) || view.state.selection.$from.parent.type.name === 'codeBlock') return false;
        view.dispatch(view.state.tr.replaceSelection(view.state.schema.nodeFromJSON(textToDoc(text)).slice(0)).scrollIntoView());
        return true;
      },
    },
    onCreate: ({ editor }) => {
      last.current = docToText(editor.state.doc);
      if (box.checklist && !box.md) editor.commands.toggleTaskList();
      if (box.fresh && !box.md) editor.commands.focus('end');
    },
    // Opening a box never rewrites its text. Only real changes are saved.
    onUpdate: ({ editor }) => {
      const md = docToText(editor.state.doc);
      if (md !== last.current) { last.current = md; calls.current.onChange(md); }
    },
  }, []);
  // Undo and outside changes arrive here. The cursor goes to where the text changed.
  useEffect(() => {
    if (!editor || !box.again) return;
    const before = editor.state.doc;
    editor.commands.setContent(textToDoc(box.md, box.links), { emitUpdate: false });
    last.current = docToText(editor.state.doc);
    const end = before.content.findDiffEnd(editor.state.doc.content), start = before.content.findDiffStart(editor.state.doc.content);
    if (end) editor.commands.setTextSelection(Math.max(end.b, start ?? 0));
  }, [editor, box.again]);
  useEffect(() => { editor?.setOptions({ editorProps: { ...editor.options.editorProps, attributes: { ...editor.options.editorProps.attributes, 'aria-label': label } } }); }, [editor, label]);
  const is = useEditorState({ editor, selector: ({ editor: e }) => e && ({ bold: e.isActive('bold'), italic: e.isActive('italic'), bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), task: e.isActive('taskList'), link: e.isActive('link') }) }) ?? {};
  const run = fn => () => fn(editor.chain().focus()).run();
  const saveLink = e => {
    e.preventDefault();
    const raw = link.trim(), href = !raw ? '' : /^(https?:|mailto:)/i.test(raw) ? raw : /^\S+@\S+\.\S+$/.test(raw) ? `mailto:${raw}` : `https://${raw.replace(/^[a-z]+:\/*/i, '')}`;
    setLink(null);
    const c = editor.chain().focus().extendMarkRange('link');
    if (!href) c.unsetLink().run();
    else if (editor.state.selection.empty && !is.link) c.insertContent({ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href } }] }).run();
    else c.setLink({ href }).run();
  };
  return <>
    <EditorContent editor={editor} />
    <div className="text-tools" role="toolbar" aria-label="Formatting">
      <Tool label="Bold" on={is.bold} onClick={run(c => c.toggleBold())}><b>B</b></Tool>
      <Tool label="Italic" on={is.italic} onClick={run(c => c.toggleItalic())}><i>I</i></Tool>
      <Tool label="List" on={is.bullet} onClick={run(c => c.toggleBulletList())}><Icon name="list" /></Tool>
      <Tool label="Numbered list" on={is.ordered} onClick={run(c => c.toggleOrderedList())}><Icon name="numbers" /></Tool>
      <Tool label="Checklist" on={is.task} onClick={run(c => c.toggleTaskList())}><Icon name="checks" /></Tool>
      <Tool label="Link" on={is.link} onClick={() => setLink(editor.getAttributes('link').href ?? '')}><Icon name="link" /></Tool>
    </div>
    {link !== null && <Dialog title="Link" className="small" onClose={() => setLink(null)} footer={<button className="btn primary" form="link-form">Save</button>}>
      <form id="link-form" onSubmit={saveLink}><label className="field"><span>Web address</span><input data-autofocus value={link} onChange={e => setLink(e.target.value)} /></label></form></Dialog>}
  </>;
}

function TableBox({ box, label, onChange }) {
  const { slug } = useContext(Pictures);
  const save = useRef(onChange);
  save.current = onChange;
  const last = useRef(null);
  const editor = useEditor({
    extensions: tableExtensions(src => localPicture(slug, src)),
    content: tableToDoc(box.md, box.links),
    editorProps: { handleDOMEvents, attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': 'true', class: 'rich' } },
    onCreate: ({ editor }) => { last.current = docToTable(editor.state.doc); if (box.fresh) editor.commands.focus('start'); },
    onUpdate: ({ editor }) => { const md = docToTable(editor.state.doc); if (md !== last.current) { last.current = md; save.current(md); } },
  }, []);
  const size = useEditorState({ editor, selector: ({ editor: e }) => e && [e.state.doc.firstChild.childCount, e.state.doc.firstChild.firstChild.childCount] }) ?? [0, 0];
  // The first row holds the column names and always stays.
  const inHead = useEditorState({ editor, selector: ({ editor: e }) => !!e?.isActive('tableHeader') });
  const run = fn => () => fn(editor.chain().focus()).run();
  return <>
    <EditorContent editor={editor} />
    <div className="text-tools" role="toolbar" aria-label="Table">
      <button type="button" className="btn quiet" onMouseDown={e => e.preventDefault()} onClick={run(c => c.addRowAfter())}><Icon name="plus" />Row</button>
      <button type="button" className="btn quiet" onMouseDown={e => e.preventDefault()} onClick={run(c => c.addColumnAfter())}><Icon name="plus" />Column</button>
      <button type="button" className="btn quiet" disabled={inHead || size[0] < 2} onMouseDown={e => e.preventDefault()} onClick={run(c => c.deleteRow())}>Delete row</button>
      <button type="button" className="btn quiet" disabled={size[1] < 2} onMouseDown={e => e.preventDefault()} onClick={run(c => c.deleteColumn())}>Delete column</button>
    </div>
  </>;
}

function PicturesBox({ box, onChange, label }) {
  const pictures = useContext(Pictures);
  const [list, setList] = useState(() => parsePictures(box.md));
  const now = useRef(list);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const set = next => { now.current = next; setList(next); onChange(serializePictures(next)); };
  const add = async files => { setBusy(true); const added = await uploadPictures(pictures, files); setBusy(false); if (added.length) set([...now.current, ...added]); };
  return <div className={`pictures-in ${list.length ? '' : 'none'}`} role="group" aria-label={label}
    onDragOver={e => { if (hasPictures(e.dataTransfer)) e.preventDefault(); }} onDrop={e => { if (e.dataTransfer.files.length) { e.preventDefault(); add(e.dataTransfer.files); } }}>
    {list.map((p, i) => { const src = localPicture(pictures.slug, p.src); return <figure key={`${i}${p.src}`}>
      {src ? <img src={src} alt={p.note} loading="lazy" /> : <a href={/^https?:/i.test(p.src) ? p.src : undefined} target="_blank" rel="noreferrer">Picture on the web</a>}
      <div className="row"><input value={p.note} aria-label={`Note for picture ${i + 1}`} onChange={e => set(list.map((x, n) => n === i ? { ...x, note: e.target.value } : x))} />
        <button type="button" className="icon-btn" aria-label={`Remove picture ${i + 1}`} onClick={() => set(list.filter((_, n) => n !== i))}><Icon name="close" /></button></div></figure>; })}
    <button type="button" className="drop" disabled={busy || !pictures.slug} onClick={() => input.current.click()}><Icon name="image" /><b>{busy ? 'Adding...' : pictures.slug ? 'Add pictures' : 'Pictures'}</b></button>
    <input ref={input} type="file" accept={PICTURE_TYPES} multiple hidden onChange={e => { add(e.target.files); e.target.value = ''; }} />
  </div>;
}

const Swatches = ({ list, onChange }) => <div className="palette">
  {list.map((c, i) => <div key={i} className="swatch">
    <input type="color" value={/^#[0-9a-f]{6}/i.test(c.hex) ? c.hex.slice(0, 7) : /^#[0-9a-f]{3}/i.test(c.hex) ? `#${[...c.hex.slice(1, 4)].map(x => x + x).join('')}` : '#000000'} onChange={e => onChange(list.map((x, n) => n === i ? { ...x, hex: e.target.value } : x))} aria-label={`Color ${i + 1}`} />
    <input value={c.name ?? ''} onChange={e => onChange(list.map((x, n) => n === i ? { ...x, name: e.target.value } : x))} aria-label={`Name of color ${i + 1}`} />
    <div className="row"><code>{String(c.hex ?? '')}</code><span className="grow" /><button type="button" className="icon-btn" aria-label={`Remove color ${i + 1}`} onClick={() => onChange(list.filter((_, n) => n !== i))}><Icon name="close" /></button></div>
  </div>)}
  <button type="button" className="drop" onClick={() => onChange([...list, { hex: COLORS[list.length % COLORS.length], name: '' }])}><Icon name="plus" /><b>Add color</b></button>
</div>;

function PaletteBox({ box, onChange }) {
  const [list, setList] = useState(() => parsePalette(box.md));
  return <Swatches list={list} onChange={next => { setList(next); onChange(serializePalette(next)); }} />;
}
