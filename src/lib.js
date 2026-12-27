import { useCallback, useEffect, useRef, useState } from 'react';
import { parseBody, serializeBody } from '../shared/markdown.js';
import { History } from '../shared/history.js';

export async function api(method, url, body, headers) {
  const raw = body instanceof Blob;
  let res;
  try {
    res = await fetch(`/api${url}`, { method, keepalive: method === 'PUT' && JSON.stringify(body).length < 30000,
      headers: body == null ? {} : raw ? headers : { 'Content-Type': 'application/json' },
      body: body == null ? undefined : raw ? body : JSON.stringify(body) });
  } catch { throw new Error('The app is not responding. Check that its window is still open.'); }
  const json = await res.json().catch(() => ({ error: 'Unexpected answer from the app.' }));
  if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status, current: json.current });
  return json;
}
export const gameUrl = (g, ...rest) => ['/games', ...[g, ...rest].map(encodeURIComponent)].join('/').replace(/%2F/g, '/');
export const imageUrl = (g, name) => `/api/games/${encodeURIComponent(g)}/images/${encodeURIComponent(name)}`;
export const trashDir = game => game.dir.replace(/games\/[^/]+$/, '.trash');
// A cover is written as images/name.png.
export const coverUrl = (g, cover) => cover ? imageUrl(g, String(cover).replace(/^images\//, '')) : undefined;
export const link = (...parts) => `#/${parts.map(encodeURIComponent).join('/')}`;

const listeners = new Set();
export const toast = (text, bad) => listeners.forEach(l => l({ text, bad, id: Math.random() }));
export const onToast = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const attempt = async fn => { try { return await fn(); } catch (e) { toast(e.message, true); } };

export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p); } catch { return p; } });
  const [route, set] = useState(read);
  useEffect(() => {
    const on = () => set(read());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}

// Loads now, and again whenever the window gets focus, because files may change outside the app.
export function useLoad(url) {
  const [state, set] = useState({ url, data: null, error: null });
  const current = useRef(url);
  current.current = url;
  const reload = useCallback(async () => {
    try { const data = await api('GET', url); if (current.current === url) set({ url, data, error: null }); return data; }
    catch (error) { if (current.current === url) set(s => ({ url, data: error.status ? null : s.url === url ? s.data : null, error })); }
  }, [url]);
  useEffect(() => {
    reload();
    addEventListener('focus', reload);
    return () => removeEventListener('focus', reload);
  }, [reload]);
  const setData = useCallback(fn => set(s => s.data && s.url === url ? { ...s, data: fn(s.data) } : s), [url]);
  return { data: state.url === url ? state.data : null, error: state.url === url ? state.error : null, reload, setData };
}

const open = doc => ({ data: doc.data, ...parseBody(doc.body) });

// Autosaving editor state for one Markdown file. Refuses to overwrite changes made outside the app.
export function useDoc(url, doc, onSaved) {
  const [draft, setDraft] = useState(() => open(doc));
  const [status, setStatus] = useState('saved');
  const [conflict, setConflict] = useState(null);
  const r = useRef(null);
  r.current ??= { history: new History(), draft, version: doc.version, dirty: false, saving: null, timer: 0, conflict: null, mounted: true };
  r.current.onSaved = onSaved;

  const adopt = useCallback(d => {
    const s = r.current;
    // Going back past a change from outside would undo somebody else's work.
    s.history.clear();
    s.version = d.version; s.draft = open(d); s.dirty = false; s.conflict = null;
    setDraft(s.draft); setConflict(null); setStatus('saved');
  }, []);

  const flush = useCallback(() => {
    const s = r.current;
    clearTimeout(s.timer);
    if (s.saving) return s.saving;
    if (!s.dirty || s.conflict) return Promise.resolve();
    s.saving = (async () => {
      while (s.dirty) {
        s.dirty = false;
        setStatus('saving');
        try {
          const saved = await api('PUT', url, { data: s.draft.data, body: serializeBody(s.draft), version: s.version });
          s.version = saved.version;
          s.onSaved(saved);
          setStatus('saved');
        } catch (e) {
          s.dirty = true;
          if (e.status === 409 && e.current) { s.conflict = e.current; setConflict(e.current); }
          else if (s.mounted) s.timer = setTimeout(flushRef.current, 4000);
          setStatus('error');
          if (!s.mounted || e.status !== 409) toast(`Not saved. ${e.message}`, true);
          break;
        }
      }
      s.saving = null;
    })();
    return s.saving;
  }, [url]);
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const put = useCallback(draft => {
    const s = r.current;
    s.draft = draft;
    s.dirty = true;
    setDraft(s.draft);
    setStatus(v => v === 'error' ? v : 'saving');
    clearTimeout(s.timer);
    s.timer = setTimeout(flush, 600);
  }, [flush]);
  const change = useCallback(fn => {
    const s = r.current, next = { ...s.draft, ...fn(s.draft) };
    s.history.add(s.draft, next);
    put(next);
  }, [put]);
  const travel = useCallback(way => { const s = r.current, to = s.history[way](s.draft); if (to) put(to); }, [put]);

  useEffect(() => {
    const s = r.current;
    if (!s.dirty && !s.saving && doc.version !== s.version) adopt(doc);
  }, [doc, adopt]);

  useEffect(() => {
    const s = r.current;
    s.mounted = true;
    const leave = e => { if (s.dirty) { flush(); e.preventDefault(); } };
    addEventListener('beforeunload', leave);
    return () => { s.mounted = false; removeEventListener('beforeunload', leave); flush(); };
  }, [flush]);

  const resolve = keepMine => {
    const s = r.current;
    if (!keepMine) return adopt(s.conflict);
    s.version = s.conflict.version; s.conflict = null; setConflict(null);
    return flush();
  };
  const { past, future } = r.current.history;
  return { travel, canUndo: past.length > 0, canRedo: future.length > 0, draft, change, setField: (k, v) => change(d => ({ data: { ...d.data, [k]: v } })), status, conflict, resolve, flush, isSaved: () => !r.current.dirty, error: doc.error };
}
