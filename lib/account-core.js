// Cuentas (usuario y clave) y punto de registro. El servidor nunca recibe la clave: solo un valor derivado,
// del que guarda el hash, y un sobre cifrado que solo se abre con la clave.
import { createHash, timingSafeEqual } from 'node:crypto';
export const LOCK = 15 * 60000, MAX_FAILS = 10;
const HEX = /^[a-f0-9]{64}$/, hash = v => createHash('sha256').update(v).digest();
const reply = (status, body = '') => ({ status, body: Buffer.from(body), type: 'application/octet-stream' });
export function createAccounts({ known, accounts, points, now = Date.now }) {
  const tries = new Map();
  async function account({ method, id, access, owner, body }) {
    if (!HEX.test(id ?? '') || !HEX.test(access ?? '')) return reply(400);
    if (method === 'GET') {
      const t = now(); for (const [k, v] of tries) if (v.until < t) tries.delete(k);
      const n = tries.get(id) ?? { fails: 0, until: t + LOCK };
      if (n.fails >= MAX_FAILS || tries.size > 5000) return reply(429);
      n.fails++; tries.set(id, n); // se cuenta antes de comprobar, para que no sirva intentar en paralelo
      const a = await accounts.get(id);
      if (!a || !timingSafeEqual(hash(access), Buffer.from(a.hash, 'hex'))) return reply(401);
      tries.delete(id); return reply(200, Buffer.from(a.body, 'base64'));
    }
    if (method !== 'PUT') return reply(405);
    if (!HEX.test(owner ?? '') || !await known(owner)) return reply(403);
    if (!body?.length) return reply(400);
    if (body.length > 1000) return reply(413);
    const old = await accounts.get(id);
    if (old && old.owner !== owner) return reply(409);
    await accounts.put(id, { owner, hash: hash(access).toString('hex'), body: body.toString('base64') });
    for (const [k, v] of await accounts.all()) if (v.owner === owner && k !== id) await accounts.del(k);
    return reply(200);
  }
  /** GET: 200 si está libre o es este equipo, 409 si es otro. PUT: este equipo pasa a ser el punto. */
  async function point({ method, owner, device }) {
    if (!HEX.test(owner ?? '') || !HEX.test(device ?? '')) return reply(400);
    if (!await known(owner)) return reply(403);
    if (method === 'PUT') { await points.put(owner, device); return reply(200); }
    if (method !== 'GET') return reply(405);
    const p = await points.get(owner); return reply(!p || p === device ? 200 : 409);
  }
  /** Solo el punto de registro guarda copias; el primero que guarda queda como punto. */
  async function mayWrite(owner, device) {
    const p = await points.get(owner);
    if (p) return p === device;
    if (HEX.test(device ?? '')) await points.put(owner, device);
    return true;
  }
  return { account, point, mayWrite };
}
