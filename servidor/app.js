// Sirve la app y guarda las copias cifradas en DATA_DIR. Escucha solo dentro del servidor;
// el acceso público (https) lo da el servidor web que va delante.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handle, MAX_BYTES } from '../lib/backup-core.js';
import { createLinks } from '../lib/link-core.js';
import { createAccounts } from '../lib/account-core.js';

const root = new URL('../public/', import.meta.url).pathname, port = process.env.PORT ?? 3850, host = process.env.HOST ?? '127.0.0.1', dir = process.env.DATA_DIR;
if (!dir) { console.error('Falta DATA_DIR'); process.exit(1); }
await mkdir(dir, { recursive: true, mode: 0o700 });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const { headers } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url)));
const KEEP_DAYS = 400, file = id => join(dir, `${id}.bin`);
const missing = e => { if (e.code === 'ENOENT') return null; throw e; };
const save = async (path, body) => { const t = join(dir, `.${randomUUID()}.tmp`); try { await writeFile(t, body, { mode: 0o600 }); await rename(t, path); } catch (e) { await unlink(t).catch(() => {}); throw e; } };
const store = {
  count: async () => (await readdir(dir)).filter(f => /^[a-f0-9]{64}\.bin$/.test(f)).length,
  has: async id => (await readFile(file(id)).catch(missing)) !== null,
  get: id => readFile(file(id)).catch(missing),
  put: async (id, body) => {
    await save(file(id), body);
    await save(join(dir, `${id}.${new Date().toISOString().slice(0, 10)}.dia`), body); // una por día
    const limit = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
    for (const f of await readdir(dir)) if (f.endsWith('.dia') && f.slice(65, 75) < limit) await unlink(join(dir, f)).catch(() => {});
  },
};
const links = createLinks({ known: store.has });
const text = (id, ext) => readFile(join(dir, `${id}.${ext}`), 'utf8').catch(missing), CUENTA = /^([a-f0-9]{64})\.cuenta$/;
const accounts = {
  get: async id => JSON.parse(await text(id, 'cuenta')),
  put: (id, v) => save(join(dir, `${id}.cuenta`), JSON.stringify(v)),
  del: id => unlink(join(dir, `${id}.cuenta`)).catch(missing),
  all: async () => Promise.all((await readdir(dir)).map(f => CUENTA.exec(f)?.[1]).filter(Boolean).map(async id => [id, await accounts.get(id)])),
};
const people = createAccounts({ known: store.has, accounts, points: { get: id => text(id, 'punto'), put: (id, v) => save(join(dir, `${id}.punto`), v) } });
async function read(req) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n <= MAX_BYTES) chunks.push(c); }
  return n > MAX_BYTES ? Buffer.alloc(MAX_BYTES + 1) : Buffer.concat(chunks);
}
createServer(async (req, res) => {
  try {
    for (const h of headers[0].headers) res.setHeader(h.key, h.value);
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/api/backup') {
      const id = req.headers['x-copia'], body = await read(req);
      if (req.method === 'PUT' && /^[a-f0-9]{64}$/.test(id ?? '') && !await people.mayWrite(id, req.headers['x-punto'])) return res.writeHead(409).end();
      const r = await handle({ method: req.method, id, body }, store);
      return res.writeHead(r.status, { 'content-type': r.type, 'cache-control': 'no-store' }).end(r.body);
    }
    if (path === '/api/cuenta' || path === '/api/punto') {
      const q = { method: req.method, id: req.headers['x-cuenta'], access: req.headers['x-acceso'], owner: req.headers['x-copia'], device: req.headers['x-punto'], body: await read(req) };
      const r = await (path === '/api/cuenta' ? people.account(q) : people.point(q));
      return res.writeHead(r.status, { 'content-type': r.type, 'cache-control': 'no-store' }).end(r.body);
    }
    if (path === '/api/enlace') {
      const r = await links({ method: req.method, id: req.headers['x-enlace'], owner: req.headers['x-copia'], body: await read(req) });
      return res.writeHead(r.status, { 'content-type': r.type, 'cache-control': 'no-store' }).end(req.method === 'HEAD' ? undefined : r.body);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
    const f = normalize(path === '/' ? '/index.html' : path), data = f.includes('\0') ? null : await readFile(join(root, f)).catch(() => null);
    if (!data) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'content-length': data.length, 'cache-control': 'no-cache' }).end(req.method === 'HEAD' ? undefined : data);
  } catch (e) {
    if (e instanceof URIError) return res.writeHead(400).end();
    console.error('error', e.code ?? e.name); if (!res.headersSent) res.writeHead(503); res.end();
  }
}).listen(port, host, () => console.log(`listo en ${host}:${port}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
