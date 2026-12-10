/**
 * Contraseñas con scrypt (node:crypto, sin dependencias nativas).
 * Formato guardado en users.password_hash:  scrypt$<N>$<r>$<p>$<salt b64>$<hash b64>   ·   users.password_algo = 'scrypt'
 * Los hashes importados de WordPress (phpass / wp-bcrypt) se verifican y rehashean en la fase de migración.
 */
import { randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';

const N = 16384;
const R = 8;
const P = 1;
const LEN = 64;

const scrypt = (pw: string, salt: Buffer, n: number, r: number, p: number) =>
  new Promise<Buffer>((ok, ko) => _scrypt(pw.normalize('NFKC'), salt, LEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? ko(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string | null | undefined) {
  if (!stored?.startsWith('scrypt$')) return false;
  const [, n, r, p, salt, hash] = stored.split('$');
  if (!n || !r || !p || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), Number(n), Number(r), Number(p));
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Hash de relleno: si el correo no existe se verifica igual contra este, para no revelar por tiempo qué cuentas existen. */
export const DUMMY_HASH = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
