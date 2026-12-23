const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const unhex = s => Uint8Array.from(s.match(/../g), x => parseInt(x, 16));
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 signos, sin I, O, 0, 1

async function pbkdf(pin, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, k, 256));
}
export async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await pbkdf(pin, salt) };
}
export const checkPin = async (pin, saved) => !!saved && await pbkdf(pin, unhex(saved.salt)) === saved.hash;

export const newCode = () => [...crypto.getRandomValues(new Uint8Array(20))].map(b => ALPHABET[b % 32]).join('').match(/.{4}/g).join('-');
export const normalizeCode = c => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
// El código tiene 100 bits al azar: un hash simple con prefijo basta para derivar.
const derive = (label, code) => crypto.subtle.digest('SHA-256', enc.encode(`biometrico:${label}:${normalizeCode(code)}`));
export const backupId = async code => hex(await derive('id', code));
const key = async code => crypto.subtle.importKey('raw', await derive('key', code), 'AES-GCM', false, ['encrypt', 'decrypt']);
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function seal(data, code) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = await pipe(enc.encode(JSON.stringify(data)), new CompressionStream('gzip'));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(code), plain));
  const out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12); return out;
}
export async function unseal(bytes, code) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await key(code), bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(await pipe(new Uint8Array(plain), new DecompressionStream('gzip'))));
}

export const newLink = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
export const linkId = async digits => hex(await derive('enlace', digits));

// ---------- Usuario y clave ----------
export const cleanUser = u => u.normalize('NFC').trim().toLowerCase();
export const newDevice = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export function checkAccount(user, pass) {
  if (!/^[\p{L}\p{N}._@-]{3,40}$/u.test(cleanUser(user))) throw new Error('El usuario debe tener al menos 3 letras o números, sin espacios.');
  if (pass.length < 8) throw new Error('La clave debe tener al menos 8 letras o números.');
  if (new Set(pass).size < 4 || '01234567890123456789 98765432109876543210'.includes(pass) || pass.toLowerCase() === cleanUser(user)) throw new Error('Esa clave es muy fácil de adivinar. Usa otra.');
}
/** De usuario y clave salen: id público, acceso para el servidor y secreto que nunca sale del equipo. */
export async function accountKeys(user, pass) {
  const u = cleanUser(user), k = await crypto.subtle.importKey('raw', enc.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`biometrico:cuenta:${u}`), iterations: 600000 }, k, 512));
  return { id: hex(await crypto.subtle.digest('SHA-256', enc.encode(`biometrico:usuario:${u}`))), access: bits.slice(0, 64), secret: bits.slice(64) };
}
