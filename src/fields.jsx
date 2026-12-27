import { useRef, useState } from 'react';
import { Dialog, Icon } from './ui.jsx';
import { Move, swap } from './customize.jsx';

const EDIT = '\u0000edit';
// A dropdown whose last entry opens its list of choices.
export const ChoiceSelect = ({ label, value, options, onChange, onEdit, show = s => s }) => (
  <select aria-label={label} value={value} onChange={e => e.target.value === EDIT ? onEdit() : onChange(e.target.value)}>
    <option value="">Not set</option>
    {value && !options.includes(value) && <option value={value}>{show(value)}</option>}
    {options.map(o => <option key={o} value={o}>{show(o)}</option>)}
    <option value={EDIT}>Edit choices...</option>
  </select>
);

// Calls onSave with the name, the choices, and a function that says what a value is called now.
export function ChoicesDialog({ title, name, options, onSave, onClose }) {
  const item = text => ({ text, was: text, key: Math.random() });
  const [label, setLabel] = useState(name);
  const [items, setItems] = useState(() => (options.length ? options : ['', '']).map(item));
  const list = useRef(null);
  const texts = [...new Set(items.map(i => i.text.trim()).filter(Boolean))];
  const add = () => { setItems(l => [...l, item('')]); setTimeout(() => list.current?.querySelector('li:last-child input')?.focus()); };
  const save = () => {
    onSave(label?.trim(), texts, v => options.includes(v) ? items.find(i => i.was === v)?.text.trim() ?? '' : v);
    onClose();
  };
  return <Dialog title={title} className="small" onClose={onClose} footer={<button className="btn primary" disabled={!texts.length} onClick={save}>Save</button>}>
    {name !== undefined && <label className="field"><span>Name (optional)</span><input data-autofocus value={label} onChange={e => setLabel(e.target.value)} /></label>}
    <h3>Choices</h3>
    <ul className="edit-list" ref={list}>{items.map((x, i) => <li key={x.key}>
      <input value={x.text} aria-label={`Choice ${i + 1}`} onChange={e => setItems(items.map((y, n) => n === i ? { ...y, text: e.target.value } : y))}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } }} />
      <Move name={`choice ${i + 1}`} first={i === 0} last={i === items.length - 1} onMove={by => setItems(swap(items, i, i + by))} />
      <button className="icon-btn" aria-label={`Remove choice ${i + 1}`} onClick={() => setItems(items.filter((_, n) => n !== i))}><Icon name="close" /></button></li>)}</ul>
    <button className="btn quiet" onClick={add}><Icon name="plus" />Add a choice</button>
  </Dialog>;
}
