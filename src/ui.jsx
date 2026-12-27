import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onToast } from './lib.js';

const PATHS = {
  plus: 'M12 5v14M5 12h14', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4', close: 'M6 6l12 12M18 6L6 18',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', inbox: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6',
};
export const Icon = ({ name }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;

export function Area({ value, onChange, className = '', minRows = 1, ...rest }) {
  const ref = useRef(null);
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
