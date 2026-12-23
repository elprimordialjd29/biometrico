// Clave dinámica de 6 números para conectar otro equipo. Vive en memoria: vence, sirve una vez,
// y tras 10 intentos fallidos se anulan todas y se bloquea la consulta hasta que pase el plazo.
export const TTL = 5 * 60000, MAX_FAILS = 10;
const HEX = /^[a-f0-9]{64}$/, reply = (status, body = '') => ({ status, body: Buffer.from(body), type: 'application/octet-stream' });
export function createLinks({ known, now = Date.now }) {
  const links = new Map(); let fails = 0, until = 0;
  return async ({ method, id, owner, body }) => {
    if (!HEX.test(id ?? '')) return reply(400);
    const t = now();
    for (const [k, v] of links) if (v.exp < t) links.delete(k);
    if (until < t) fails = 0;
    if (method === 'GET') {
      if (fails >= MAX_FAILS) return reply(429);
      const link = links.get(id);
      if (!link) { if (!fails++) until = t + TTL; if (fails >= MAX_FAILS) { links.clear(); until = t + TTL; } return reply(404); }
      links.delete(id); return reply(200, link.body);
    }
    if (method !== 'PUT' && method !== 'HEAD') return reply(405);
    if (!HEX.test(owner ?? '') || !await known(owner)) return reply(403);
    if (method === 'HEAD') return reply(links.get(id)?.owner === owner ? 200 : 404);
    if (!body?.length) return reply(400);
    if (body.length > 1000) return reply(413);
    for (const [k, v] of links) if (v.owner === owner) links.delete(k);
    links.set(id, { owner, body, exp: t + TTL }); return reply(200);
  };
}
