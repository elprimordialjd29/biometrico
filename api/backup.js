import { get, head, list, put, BlobNotFoundError } from '@vercel/blob';
import { handle, MAX_BYTES } from '../lib/backup-core.js';

const path = id => `copias/${id}`, access = 'private';
const missing = e => { if (e instanceof BlobNotFoundError) return null; throw e; };
const store = {
  count: async () => (await list({ prefix: 'copias/' })).blobs.length,
  has: async id => !!await head(path(id)).catch(missing),
  get: async id => {
    const r = await get(path(id), { access, useCache: false }).catch(missing);
    return r?.stream ? Buffer.from(await new Response(r.stream).arrayBuffer()) : null;
  },
  put: (id, body) => put(path(id), body, { access, allowOverwrite: true, addRandomSuffix: false, contentType: 'application/octet-stream' }),
};
async function run(req) {
  let r;
  try {
    const size = Number(req.headers.get('content-length') ?? 0);
    const body = req.method === 'PUT' && size <= MAX_BYTES ? Buffer.from(await req.arrayBuffer()) : size ? Buffer.alloc(MAX_BYTES + 1) : undefined;
    r = await handle({ method: req.method, id: req.headers.get('x-copia'), body }, store);
  } catch (e) {
    console.error('copia', e.name);
    r = { status: 503, body: Buffer.from('{"error":"almacenamiento"}'), type: 'application/json' };
  }
  return new Response(r.body, { status: r.status, headers: { 'content-type': r.type, 'cache-control': 'no-store' } });
}
export const GET = run;
export const PUT = run;
