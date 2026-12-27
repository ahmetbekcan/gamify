import express from 'express';
import { HttpError, IMAGE_TYPES } from './store.js';

export function createApp(store, sync) {
  const app = express();
  app.disable('x-powered-by');
  // Only this computer may talk to the app, and other websites may not write through the browser.
  app.use((req, res, next) => {
    const host = req.headers.host ?? '';
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return res.status(403).json({ error: 'Forbidden' });
    const origin = req.headers.origin;
    if (req.method !== 'GET' && origin && origin !== `http://${host}`) return res.status(403).json({ error: 'Forbidden' });
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  const api = express.Router();
  api.use(express.json({ limit: '5mb' }));
  const ok = fn => (req, res) => res.json(fn(req) ?? { ok: true });
  api.get('/health', ok(() => ({ app: 'gamify' })));
  api.get('/games', ok(() => store.listGames()));
  api.post('/games', ok(r => store.createGame(r.body ?? {})));
  api.get('/games/:g', ok(r => store.getGame(r.params.g)));
  api.put('/games/:g', ok(r => store.saveDetails(r.params.g, r.body ?? {})));
  api.delete('/games/:g', ok(r => store.deleteGame(r.params.g)));
  api.put('/games/:g/docs/:id', ok(r => store.saveGameDoc(r.params.g, r.params.id, r.body ?? {})));
  api.delete('/games/:g/docs/:id', ok(r => store.deleteSection(r.params.g, r.params.id)));
  api.post('/games/:g/boards/:b', ok(r => store.createFeature(r.params.g, r.body ?? {}, r.params.b)));
  api.put('/games/:g/boards/:b/:f', ok(r => store.saveFeature(r.params.g, r.params.f, r.body ?? {}, r.params.b)));
  api.delete('/games/:g/boards/:b/:f', ok(r => store.deleteFeature(r.params.g, r.params.f, r.params.b)));
  api.post('/games/:g/images', express.raw({ type: Object.keys(IMAGE_TYPES), limit: '30mb' }),
    ok(r => store.addImage(r.params.g, r.query.name ?? '', r.headers['content-type'], r.body)));
  api.get('/games/:g/images/:name', (req, res) => res.sendFile(store.imagePath(req.params.g, req.params.name), { dotfiles: 'allow' }));
  api.get('/templates', ok(() => store.listTemplates()));
  api.post('/templates', ok(r => store.saveTemplate(r.body ?? {})));
  api.put('/templates/:t', ok(r => store.renameTemplate(r.params.t, r.body?.title)));
  api.delete('/templates/:t', ok(r => store.deleteTemplate(r.params.t)));
  api.get('/controls', ok(() => store.listControls()));
  api.post('/controls', ok(r => store.createControl(r.body ?? {})));
  api.put('/controls/:c', ok(r => store.saveControl(r.params.c, r.body ?? {})));
  api.delete('/controls/:c', ok(r => store.deleteControl(r.params.c)));
  api.get('/inbox', ok(() => store.inbox()));
  api.post('/inbox', ok(r => store.addInbox(r.body?.text)));
  api.delete('/inbox/:id', ok(r => store.removeInbox(r.params.id)));
  api.get('/search', ok(r => store.search(String(r.query.q ?? ''))));
  const later = fn => async (req, res) => res.json(await fn(req) ?? { ok: true });
  api.get('/sync', later(() => sync.status()));
  api.post('/sync', later(r => sync.sync(r.body)));
  api.post('/sync/connect', later(r => sync.connect(r.body)));
  api.delete('/sync', later(() => sync.disconnect()));
  api.use((req, res) => res.status(404).json({ error: 'Not found' }));
  api.use((err, req, res, next) => {
    const status = err.status ?? 500;
    if (status === 500) console.error(err);
    const message = err instanceof HttpError ? err.message : status === 413 ? 'This file is too large.' : `Something went wrong: ${err.message}`;
    res.status(status).json({ error: message, ...err.extra });
  });
  app.use('/api', api);
  return app;
}
