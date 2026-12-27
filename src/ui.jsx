import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onToast } from './lib.js';

const PATHS = {
  plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4', close: 'M6 6l12 12M18 6L6 18',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', inbox: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4', beside: 'M4 5h7v14H4zM18 9v6M15 12h6', grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01', list: 'M9 6h11M9 12h11M9 18h11M4.5 6v.01M4.5 12v.01M4.5 18v.01',
  numbers: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 14h3l-3 4h3', checks: 'M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M12 6h8M12 13h8M12 19h8', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  edit: 'M4 20l1-4L16 5l3 3L8 19z', folder: 'M3 6h6l2 2h10v11H3z', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3',
  more: 'M6 12v.01M12 12v.01M18 12v.01', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
};
export const Icon = ({ name }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;

export function Area({ value, onChange, className = '', minRows = 1, areaRef, ...rest }) {
  const own = useRef(null), ref = areaRef ?? own;
  const fit = () => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; } };
  useLayoutEffect(fit, [value]);
  useEffect(() => {
    let width = 0;
    const o = new ResizeObserver(([e]) => { if (e.contentRect.width !== width) { width = e.contentRect.width; fit(); } });
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return <textarea ref={ref} rows={minRows} className={className} value={value} onChange={e => onChange(e.target.value)} {...rest} />;
}

export function Dialog({ title, onClose, className = '', children, footer }) {
  const ref = useRef(null);
  // showModal would focus the Close button, so the field marked data-autofocus gets focus instead.
  // A layout effect closes the dialog while it is still in the page, which gives focus back to the opener.
  useLayoutEffect(() => {
    const d = ref.current;
    d.showModal();
    (d.querySelector('[data-autofocus]') ?? d.firstElementChild).focus();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className={className} aria-label={title} onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
      onMouseDown={e => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-in" tabIndex={-1}>
        <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        <div className="dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  );
}

export function Confirm({ title, text, action, onYes, onClose }) {
  return <Dialog title={title} onClose={onClose} className="small" footer={<>
    <button className="btn" onClick={onClose}>Cancel</button><button className="btn danger" onClick={onYes}>{action}</button></>}><p>{text}</p></Dialog>;
}

// Options are plain words, or { id, title } pairs.
export const Select = ({ label, value, options, onChange }) => (
  <label className="field"><span>{label}</span>
    <select value={value} onChange={e => onChange(e.target.value)}>
      {!options.some(o => (o.id ?? o) === value) && <option value={value}>{value || 'Not set'}</option>}
      {options.map(o => o.id ? <option key={o.id} value={o.id}>{o.title}</option> : <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>)}
    </select></label>
);

export const SaveState = ({ status }) => <span className={`save ${status}`} role="status">{{ saved: 'Saved', saving: 'Saving...', error: 'Not saved' }[status]}</span>;

// Undo and redo for one page, with the usual keys.
export function UndoRedo({ doc }) {
  const ref = useRef(null), now = useRef(null);
  now.current = doc;
  useEffect(() => {
    const on = e => {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (k !== 'z' && k !== 'y')) return;
      // Only the window on top listens. Boxes that are not part of the page, such as the search, keep their own undo.
      const top = [...document.querySelectorAll('dialog[open]')].at(-1);
      if (top && !top.contains(ref.current)) return;
      if (e.target.matches?.('input,textarea,select') && !e.target.closest('.undoable')) return;
      e.preventDefault(); e.stopPropagation();
      now.current.travel(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    };
    addEventListener('keydown', on, true);
    return () => removeEventListener('keydown', on, true);
  }, []);
  // Keeps the cursor where it is when a button is clicked.
  const stay = e => e.preventDefault();
  return <span className="undo" ref={ref}>
    <button type="button" className="icon-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!doc.canUndo} onMouseDown={stay} onClick={() => doc.travel('undo')}><Icon name="undo" /></button>
    <button type="button" className="icon-btn" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!doc.canRedo} onMouseDown={stay} onClick={() => doc.travel('redo')}><Icon name="redo" /></button></span>;
}

export function DocNotices({ doc }) {
  if (doc.error) return <div className="notice" role="alert"><p>{doc.error}. Fix the file in a text editor, then come back. Changes made here will not be saved.</p></div>;
  if (doc.conflict) return <div className="notice" role="alert">
    <p>This file was changed outside the app while you were editing. Which version do you want?</p>
    <button className="btn" onClick={() => doc.resolve(false)}>Load the file</button>
    <button className="btn" onClick={() => doc.resolve(true)}>Keep what I typed</button></div>;
  return null;
}

export function Toasts() {
  const [items, set] = useState([]);
  useEffect(() => onToast(t => {
    set(l => [...l.filter(x => x.text !== t.text), t].slice(-3));
    setTimeout(() => set(l => l.filter(x => x.id !== t.id)), t.bad ? 7000 : 3000);
  }), []);
  // A popover stays above open dialogs.
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (el.matches(':popover-open')) el.hidePopover(); if (items.length) el.showPopover(); }, [items]);
  return <div ref={ref} popover="manual" className="toasts" aria-live="polite">{items.map(t => <div key={t.id} className={t.bad ? 'bad' : ''}>{t.text}</div>)}</div>;
}

// A small landscape drawn from the title, so every game is recognizable before it has a cover.
export function Cover({ slug, src }) {
  if (src) return <img className="cover" src={src} alt="" />;
  let n = 7;
  for (const c of slug) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => (n = (n * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  rnd();
  const hue = Math.floor(rnd() * 360), hue2 = (hue + 30 + rnd() * 60) % 360;
  const sun = [50 + rnd() * 220, 40 + rnd() * 35, 16 + rnd() * 18];
  const hills = [0, 1, 2].map(i => {
    const pts = Array.from({ length: 7 }, (_, x) => `${x * 53.4},${85 + i * 26 - rnd() * 42}`);
    return `M0,180 L${pts.join(' L')} L320,180Z`;
  });
  return (
    <svg className="cover" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="180" fill={`hsl(${hue} 45% 62%)`} />
      <circle cx={sun[0]} cy={sun[1]} r={sun[2]} fill={`hsl(${hue2} 80% 86%)`} />
      {hills.map((d, i) => <path key={i} d={d} fill={`hsl(${hue2} ${38 + i * 4}% ${48 - i * 14}%)`} />)}
    </svg>
  );
}
