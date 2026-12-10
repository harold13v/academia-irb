/** Imprime un JWT de sesión para una alumna de demo (para Playwright: IRB_SESSION). Uso: npm run session:token -- alumna@demo.test */
import { SignJWT } from 'jose';
import postgres from 'postgres';

const email = process.argv[2] ?? 'alumna@demo.test';
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const [u] = await sql<{ id: string }[]>`select id from users where email = ${email}`;
await sql.end();
if (!u) {
  console.error(`No existe la cuenta ${email}. Corre primero npm run db:seed:demo.`);
  process.exit(1);
}
const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(u.id).setIssuedAt().setExpirationTime('30d').sign(new TextEncoder().encode(process.env.APP_SECRET!));
console.log(jwt);
