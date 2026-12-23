// Servidor local de prueba: mismas cabeceras que producción; las copias quedan en memoria.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handle } from './lib/backup-core.js';
const root = new URL('./public/', import.meta.url).pathname, port = process.env.PORT ?? 3000;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const { headers } = JSON.parse(await readFile(new URL('./vercel.json', import.meta.url)));
const mem = new Map(), store = { count: async () => mem.size, has: async k => mem.has(k), get: async k => mem.get(k) ?? null, put: async (k, b) => { mem.set(k, b); } };
createServer(async (q, s) => {
  for (const h of headers[0].headers) s.setHeader(h.key, h.value);
  s.setHeader('cache-control', 'no-store');
  const path = new URL(q.url, 'http://x').pathname;
  if (path === '/api/backup') {
    const chunks = []; for await (const c of q) chunks.push(c);
    const r = await handle({ method: q.method, id: q.headers['x-copia'], body: Buffer.concat(chunks) }, store);
    return s.writeHead(r.status, { 'content-type': r.type }).end(r.body);
  }
  try {
    const f = normalize(decodeURIComponent(path === '/' ? '/index.html' : path));
    const data = await readFile(join(root, f));
    s.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(data);
  } catch { s.writeHead(404).end(); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
