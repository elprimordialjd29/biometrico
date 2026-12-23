// Copias con versión: un equipo solo puede guardar si partió de lo último, así varios escriben sin pisarse.
import { createHash } from 'node:crypto';
import { handle } from './backup-core.js';
export const NONE = 'ninguna';
export function versioned(store) {
  const queue = new Map(), of = b => b ? createHash('sha256').update(b).digest('hex') : NONE;
  async function run({ method, id, body, version }) {
    if (method === 'PUT' && /^[a-f0-9]{64}$/.test(id ?? '')) {
      if (!version) return { status: 428, body: Buffer.alloc(0), type: 'text/plain' };
      if (of(await store.get(id)) !== version) return { status: 412, body: Buffer.alloc(0), type: 'text/plain' };
    }
    const r = await handle({ method, id, body }, store);
    if (r.status !== 200) return r;
    const v = of(method === 'GET' ? r.body : body);
    return method === 'GET' && v === version ? { status: 304, body: Buffer.alloc(0), type: r.type, version: v } : { ...r, version: v };
  }
  return q => { // las escrituras de una misma tienda van en fila
    if (q.method !== 'PUT') return run(q);
    const p = (queue.get(q.id) ?? Promise.resolve()).catch(() => {}).then(() => run(q)); queue.set(q.id, p);
    const done = () => { if (queue.get(q.id) === p) queue.delete(q.id); }; p.then(done, done); return p;
  };
}
