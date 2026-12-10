/**
 * Crea o actualiza SOLO las 3 cuentas de demo (rol, nombre y contraseña) sin borrar nada más.
 *   pnpm accounts:demo                  crea/actualiza las cuentas
 *   pnpm accounts:demo -- --purge-old   además borra las 30 alumnas viejas (alumnaN@demo.test o alumnaN@staging.test, solo is_test)
 * Para cambiar una contraseña: ACCOUNT_PASSWORD_ADMIN=... (o _EQUIPO / _ALUMNA) pnpm accounts:demo
 */
import postgres from 'postgres';
import { hashPassword } from '../src/lib/password';

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const ACCOUNTS = [
  { email: 'alumna@demo.test', name: 'Valentina Ríos', role: 'alumno', password: process.env.ACCOUNT_PASSWORD_ALUMNA || 'Indigo-Alumna-2026', badge: null },
  { email: 'equipo@demo.test', name: 'Laura Méndez', role: 'colaborador', password: process.env.ACCOUNT_PASSWORD_EQUIPO || 'Indigo-Equipo-2026', badge: 'Equipo IRB' },
  { email: 'admin@demo.test', name: 'Administración IRB', role: 'admin', password: process.env.ACCOUNT_PASSWORD_ADMIN || 'Indigo-Admin-2026', badge: 'Equipo IRB' },
];

for (const a of ACCOUNTS) {
  const [u] = await sql<{ id: string }[]>`
    insert into users (email, name, role, staff_badge, password_hash, password_algo, is_test, circles_opt_in)
    values (${a.email}, ${a.name}, ${a.role}, ${a.badge}, ${await hashPassword(a.password)}, 'scrypt', true, true)
    on conflict (email) do update set name = excluded.name, role = excluded.role, staff_badge = excluded.staff_badge,
      password_hash = excluded.password_hash, password_algo = excluded.password_algo
    returning id`;
  // la alumna y la administración ven todos los cursos; el equipo, los que ya tenga
  if (a.role !== 'colaborador')
    await sql`insert into enrollments (user_id, course_id, origin) select ${u!.id}, id, 'manual' from courses where kind = 'course' on conflict do nothing`;
  console.log(`${a.role.padEnd(12)} ${a.email.padEnd(20)} ${a.password}`);
}
if (process.argv.includes('--purge-old')) {
  const r = await sql`delete from users where email ~ '^alumna[0-9]+@(demo|staging)\\.test$' and is_test returning id`;
  console.log(`borradas ${r.length} alumnas de demo viejas`);
}
await sql.end();
