// El servidor solo ve datos ya cifrados. El id (derivado del código de recuperación) hace de llave de acceso.
export const MAX_BYTES = 4_000_000, MAX_BACKUPS = 20;
const err = (status, error) => ({ status, body: Buffer.from(JSON.stringify({ error })), type: 'application/json' });
export async function handle({ method, id, body }, store) {
  if (!/^[a-f0-9]{64}$/.test(id ?? '')) return err(400, 'id');
  if (method === 'GET') {
    const data = await store.get(id);
    return data ? { status: 200, body: data, type: 'application/octet-stream' } : err(404, 'no existe');
  }
  if (method !== 'PUT') return err(405, 'método');
  if (!body?.length) return err(400, 'vacío');
  if (body.length > MAX_BYTES) return err(413, 'tamaño');
  if (!await store.has(id) && await store.count() >= MAX_BACKUPS) return err(403, 'límite');
  await store.put(id, body);
  return { status: 200, body: Buffer.from('{"ok":true}'), type: 'application/json' };
}
