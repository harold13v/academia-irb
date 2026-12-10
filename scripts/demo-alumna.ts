/**
 * Historia de DEMO para la cuenta alumna@demo.test sobre el catálogo REAL de la base (no crea ni borra cursos).
 *
 *   pnpm demo:alumna
 *
 * - Solo toca a alumna@demo.test (is_test): borra su historia anterior y la vuelve a generar (se puede correr varias veces).
 * - Inserta, sin pisar nada, las reglas de XP y los logros de la gamificación que falten (los del PR de misiones y en vivo).
 * - 45 días: algo más de la mitad de las clases completadas (dos cursos enteros), clases a medias para "Continuar",
 *   racha actual de tres semanas, meta diaria casi todos los días, notas, aportes y preguntas con respuestas del equipo,
 *   días completos, dos clases en vivo pasadas con su chat y notificaciones.
 * - La historia entra como EVENTOS y se procesa en la misma transacción con el motor del worker: XP, nivel, días, metas,
 *   misiones y logros salen de las mismas reglas que en producción (el worker en vivo nunca los ve pendientes).
 * Hoy deja dos de las tres misiones hechas, para que se vea el progreso del día.
 */
import Redis from 'ioredis';
import postgres from 'postgres';
import { processEvent } from '../src/worker/engine';

const sql = postgres(process.env.DATABASE_URL!, { max: 2 });
const redis = new Redis(process.env.REDIS_URL!, { maxRetriesPerRequest: null });
const EMAIL = 'alumna@demo.test';
const DAYS = 45;

const RULES = [
  ['comment', 3, 'Compartir un aporte o pregunta (máximo 3 al día)'],
  ['day_complete', 20, 'Día completo: las tres misiones del día'],
  ['live_attend', 15, 'Acompañar una clase en vivo'],
] as const;
const ACHIEVEMENTS = [
  ['racha-siete', 'Siete seguidos', 'Siete días seguidos de práctica.', 'run_days', 7, 40, 8],
  ['primera-voz', 'Primera voz', 'Compartiste tu primer aporte o pregunta.', 'comments', 1, 10, 9],
  ['dia-completo', 'Día completo', 'Cumpliste las tres misiones de un día.', 'day_complete', 1, 15, 10],
  ['semana-plena', 'Semana plena', 'Siete días completos.', 'day_complete', 7, 60, 11],
  ['en-vivo', 'En vivo', 'Acompañaste tu primera clase en vivo.', 'live_sessions', 1, 20, 12],
  ['cincuenta-dias', 'Cincuenta días', 'Cincuenta días de práctica.', 'days_practiced', 50, 150, 13],
  ['tres-cursos', 'Tres cursos', 'Completaste tres cursos.', 'course_completed', 3, 120, 14],
] as const;

/** cuántas clases completa de cada curso (slug → cantidad; 'all' = el curso entero) */
const PLAN: [string, number | 'all'][] = [
  ['meditacion-activa-el-poder-oculto-en-tu-adn', 'all'],
  ['el-campo-epicinetico-y-la-lampara-de-aladino-g1', 'all'],
  ['presentate-como-terapeuta', 'all'],
  ['meditacion-tetraedrica-de-luz-irb', 50],
  ['la-riqueza-esta-en-ti', 12],
  ['formula-anual-manifestacion-2021', 4],
];

const NOTES = [
  'Sentí calor en las manos al final de la visualización.',
  'Volver a esta parte antes de dormir.',
  'La respiración se volvió lenta sin forzarla.',
  'Lo que me pesa hoy: el trabajo. Lo solté en la exhalación.',
  'Gratitud por mi mamá y por este espacio.',
  'Escuchar la parte del minuto 6 otra vez.',
  'Hoy sí pude quedarme quieta todo el tiempo.',
  'Me quedo con la frase: "la abundancia empieza en la atención".',
  'Practicarla con mi hija el domingo.',
  'Sentí claridad para la decisión de la semana.',
  'La luz violeta se sintió muy real.',
  'Anotar tres cosas que quiero crear en 2027.',
];
const COMMENTS: { kind: 'aporte' | 'pregunta'; body: string; reply?: [string, string]; likes: number }[] = [
  { kind: 'aporte', body: 'Llevo una semana haciéndola en la mañana y llego al trabajo con otra energía. Gracias Xime 💜', likes: 6, reply: ['equipo', '¡Qué alegría leerte, Valentina! Esa constancia se nota. Sigue así.'] },
  { kind: 'pregunta', body: '¿Se puede hacer esta meditación acostada o es mejor sentada?', likes: 3, reply: ['admin', 'Puedes hacerla acostada, con la espalda apoyada. Si te da sueño, mejor sentada con la espalda recta.'] },
  { kind: 'aporte', body: 'En la parte de la gratitud me salieron lágrimas. Hacía mucho no sentía algo así.', likes: 9 },
  { kind: 'pregunta', body: '¿Cada cuánto se recomienda repetir esta clase?', likes: 2, reply: ['equipo', 'Lo ideal es una vez al día durante 21 días. Después, cuando lo sientas.'] },
  { kind: 'aporte', body: 'Tip: pongo el celular en modo avión antes de empezar y cambia todo.', likes: 11 },
  { kind: 'aporte', body: 'Hoy completé el curso de la lámpara de Aladino. Me llevo tres hábitos nuevos ✨', likes: 7, reply: ['admin', '¡Felicitaciones! Ya tienes tu certificado en el perfil.'] },
  { kind: 'pregunta', body: '¿La música de fondo se puede descargar para practicar sin internet?', likes: 4 },
  { kind: 'aporte', body: 'Semana tres seguida. Mi esposo ya me pregunta qué estoy haciendo diferente 😄', likes: 8 },
];

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
type Lesson = { id: number; course_id: number; duration_s: number; media_type: string; slug: string; course_slug: string };

async function main() {
  const [u] = await sql<{ id: string; is_test: boolean }[]>`select id, is_test from users where email = ${EMAIL}`;
  if (!u) throw new Error(`No existe ${EMAIL}: corre primero pnpm accounts:demo`);
  if (!u.is_test) throw new Error(`${EMAIL} no está marcada como cuenta de prueba (is_test): no se toca`);
  const sub = `u:${u.id}`;
  const staff = Object.fromEntries(
    (await sql<{ email: string; id: string }[]>`select email, id from users where email in ('equipo@demo.test', 'admin@demo.test')`).map((r) => [r.email.split('@')[0]!, r.id]),
  ) as Record<string, string>;

  // 1) reglas y logros que falten (no pisa valores ya editados)
  for (const [key, amount, label] of RULES) await sql`insert into gamification_rules (key, amount, label) values (${key}, ${amount}, ${label}) on conflict (key) do nothing`;
  for (const [key, title, description, type, gte, xp, position] of ACHIEVEMENTS)
    await sql`insert into achievements (key, title, description, rule, xp, position) values (${key}, ${title}, ${description}, ${sql.json({ type, gte })}, ${xp}, ${position}) on conflict (key) do nothing`;

  // 2) borra SOLO la historia de la alumna
  await sql.begin(async (tx) => {
    await tx`delete from comment_likes where comment_id in (select id from comments where user_id = ${u.id} or parent_id in (select id from comments where user_id = ${u.id}))`;
    await tx`delete from comment_favorites where user_id = ${u.id}`;
    await tx`delete from comments where parent_id in (select id from comments where user_id = ${u.id})`;
    await tx`delete from comments where user_id = ${u.id}`;
    await tx`delete from live_messages where user_id = ${u.id}`;
    await tx`delete from live_messages where session_id in (select id from live_sessions where title like '% · demo')`;
    await tx`delete from live_sessions where title like '% · demo'`;
    for (const t of ['events', 'xp_ledger', 'practice_days', 'subject_stats', 'user_achievements', 'streak_week_pauses'] as const) await tx`delete from ${tx(t)} where subject = ${sub}`;
    for (const t of ['lesson_progress', 'notes', 'notifications', 'circle_members'] as const) await tx`delete from ${tx(t)} where user_id = ${u.id}`;
    await tx`update users set created_at = now() - interval '60 days', daily_goal_min = 10, timezone = 'America/Bogota' where id = ${u.id}`;
  });

  // 3) qué completa y qué deja a medias
  const lessons = await sql<Lesson[]>`select l.id, l.course_id, coalesce(l.duration_s, 0) duration_s, l.media_type, l.slug, c.slug course_slug
    from lessons l join courses c on c.id = l.course_id order by c.id, l.position, l.id`;
  const byCourse = new Map<string, Lesson[]>();
  for (const l of lessons) byCourse.set(l.course_slug, [...(byCourse.get(l.course_slug) ?? []), l]);
  for (const c of new Set(lessons.map((l) => l.course_id))) await sql`insert into enrollments (user_id, course_id, origin) values (${u.id}, ${c}, 'manual') on conflict do nothing`;
  const queues = PLAN.map(([slug, n]) => {
    const all = byCourse.get(slug) ?? [];
    return { slug, todo: all.slice(0, n === 'all' ? all.length : n), next: n === 'all' ? null : (all[n as number] ?? null) };
  });
  // orden de práctica: el curso principal (Tetraédrica) casi todos los días; los cortos se terminan pronto; los otros se intercalan
  const order: Lesson[] = [];
  const q = Object.fromEntries(queues.map((x) => [x.slug, [...x.todo]]));
  const main = q['meditacion-tetraedrica-de-luz-irb']!;
  const side = ['meditacion-activa-el-poder-oculto-en-tu-adn', 'el-campo-epicinetico-y-la-lampara-de-aladino-g1', 'presentate-como-terapeuta', 'la-riqueza-esta-en-ti', 'formula-anual-manifestacion-2021'];
  while (Object.values(q).some((x) => x.length)) {
    if (main.length) order.push(main.shift()!);
    const s = side.find((k) => q[k]!.length);
    if (s && rnd() < 0.62) order.push(q[s]!.shift()!);
    if (!main.length && s) order.push(q[s]!.shift()!);
  }
  const fuegos = byCourse.get('fuegos')?.[0] ?? null;

  // días de práctica: los últimos 22 seguidos (racha actual), antes ~80 %
  const days: number[] = [];
  for (let back = DAYS; back >= 0; back--) if (back <= 21 || rnd() < 0.8) days.push(back);
  const perDay = new Map<number, Lesson[]>();
  let i = 0;
  for (const [k, back] of days.entries()) {
    const left = order.length - i, remainingDays = days.length - k;
    const n = back === 0 ? 1 : Math.max(1, Math.min(4, Math.round(left / remainingDays + (rnd() - 0.4))));
    perDay.set(back, order.slice(i, i + n));
    i += n;
  }
  if (i < order.length) perDay.set(1, [...(perDay.get(1) ?? []), ...order.slice(i)]);
  const commentDays = new Set(days.filter((b) => b > 0 && b <= 30).sort(() => rnd() - 0.5).slice(0, COMMENTS.length));
  const noteDays = new Set(days.filter((b) => b > 0).sort(() => rnd() - 0.5).slice(0, NOTES.length));

  let evs = 0, idem = 0;
  const run = async (name: string, props: Record<string, unknown>, at: Date) => {
    await sql.begin(async (tx) => {
      const [e] = await tx<{ id: number }[]>`insert into events (subject, name, props, idempotency_key, ts) values (${sub}, ${name}, ${tx.json(props as never)}, ${`${sub}:demo:${++idem}`}, ${at.toISOString()}) returning id`;
      await processEvent(tx as never, redis, { id: e!.id, subject: sub, name, props, ts: at });
      await tx`update events set processed_at = now() where id = ${e!.id}`;
    });
    evs++;
  };
  const at = (back: number, hour: number, min = 0) => {
    const d = new Date(Date.now() - back * 86_400_000);
    d.setUTCHours(hour + 5, min, 0, 0); // hora Colombia → UTC
    return d.getTime() > Date.now() - 60_000 ? new Date(Date.now() - (5 + Math.floor(rnd() * 30)) * 60_000) : d;
  };

  let commentIdx = 0, noteIdx = 0, completed = 0;
  for (const back of days) {
    let t = at(back, back === 0 ? 7 : 6 + Math.floor(rnd() * 4), Math.floor(rnd() * 60));
    const list = perDay.get(back) ?? [];
    // Fuegos: la práctica corta de las mañanas, uno de cada tres días
    if (fuegos && rnd() < 0.33 && back > 0) {
      const w = Math.round(fuegos.duration_s * (0.6 + rnd() * 0.4));
      await run('media.progress', { lessonId: fuegos.id, courseId: fuegos.course_id, verified: w, watched: w, backfill: true }, t);
      t = new Date(t.getTime() + (w + 120) * 1000);
    }
    for (const l of list) {
      const w = l.media_type === 'texto' ? 0 : Math.max(60, Math.round(l.duration_s * (0.92 + rnd() * 0.08)));
      if (w) await run('media.progress', { lessonId: l.id, courseId: l.course_id, verified: w, watched: w, backfill: true }, t);
      const doneAt = new Date(t.getTime() + Math.max(w, 180) * 1000);
      await sql`insert into lesson_progress (user_id, lesson_id, course_id, position_s, watched_s, percent, completed_at, updated_at)
        values (${u.id}, ${l.id}, ${l.course_id}, 0, ${w}, 100, ${doneAt.toISOString()}, ${doneAt.toISOString()})
        on conflict (user_id, lesson_id) do update set watched_s = excluded.watched_s, percent = 100, completed_at = excluded.completed_at, updated_at = excluded.updated_at`;
      await run('lesson.completed', { lessonId: l.id, courseId: l.course_id, mediaType: l.media_type, duration: l.duration_s, watched: w }, doneAt);
      completed++;
      t = new Date(doneAt.getTime() + 90_000);
    }
    const last = list[list.length - 1];
    if (last && noteDays.has(back) && noteIdx < NOTES.length) {
      const [n] = await sql<{ id: number }[]>`insert into notes (user_id, lesson_id, position_s, text, created_at) values (${u.id}, ${last.id}, ${Math.round(last.duration_s * rnd())}, ${NOTES[noteIdx++]!}, ${t.toISOString()}) returning id`;
      await run('note.created', { noteId: n!.id, lessonId: last.id }, t);
    }
    if (last && commentDays.has(back) && commentIdx < COMMENTS.length) {
      const c = COMMENTS[commentIdx++]!;
      const ct = new Date(t.getTime() + 60_000);
      const [cm] = await sql<{ id: number }[]>`insert into comments (lesson_id, user_id, kind, body, likes, created_at) values (${last.id}, ${u.id}, ${c.kind}, ${c.body}, ${c.likes}, ${ct.toISOString()}) returning id`;
      await run('comment.created', { commentId: cm!.id, lessonId: last.id }, ct);
      for (const who of Object.values(staff).slice(0, Math.min(2, c.likes))) await sql`insert into comment_likes (comment_id, user_id) values (${cm!.id}, ${who}) on conflict do nothing`;
      if (c.reply && staff[c.reply[0]]) {
        const rt = new Date(ct.getTime() + (2 + rnd() * 20) * 3_600_000);
        const [r] = await sql<{ id: number }[]>`insert into comments (lesson_id, user_id, parent_id, kind, body, likes, created_at) values (${last.id}, ${staff[c.reply[0]]!}, ${cm!.id}, 'aporte', ${c.reply[1]}, 2, ${rt.toISOString()}) returning id`;
        await sql`insert into comment_likes (comment_id, user_id) values (${r!.id}, ${u.id}) on conflict do nothing`;
        if (commentIdx <= 2) await sql`insert into comment_favorites (comment_id, user_id) values (${r!.id}, ${u.id}) on conflict do nothing`;
        await sql`insert into notifications (user_id, kind, title, body, href, read_at, created_at) values (${u.id}, 'comment',
          ${c.reply[0] === 'admin' ? 'Administración IRB respondió tu ' + c.kind : 'Laura Méndez respondió tu ' + c.kind}, ${c.reply[1].slice(0, 90)},
          ${`/cursos/${last.course_slug}/${last.slug}`}, ${back > 2 ? rt.toISOString() : null}, ${rt.toISOString()})`;
      }
    }
  }

  // 4) clases a medias: la siguiente de cada curso en curso ("Continuar donde quedaste")
  for (const [k, x] of queues.filter((x) => x.next).entries()) {
    const l = x.next!;
    const pct = [68, 41, 23][k] ?? 30;
    const w = Math.round((l.duration_s * pct) / 100);
    const ts = at(k === 0 ? 0 : k + 1, 20, 10);
    if (w) await run('media.progress', { lessonId: l.id, courseId: l.course_id, verified: w, watched: w, backfill: true }, ts);
    await sql`insert into lesson_progress (user_id, lesson_id, course_id, position_s, watched_s, percent, completed_at, updated_at)
      values (${u.id}, ${l.id}, ${l.course_id}, ${w}, ${w}, ${pct}, null, ${ts.toISOString()}) on conflict do nothing`;
  }

  // 5) dos clases en vivo pasadas (con chat) a las que asistió
  const host = staff.admin ?? staff.equipo;
  if (host) {
    for (const [title, back, peak, chat] of [
      ['Meditación de luz en vivo · demo', 9, 31, ['¡Buenas noches desde Medellín! 💜', 'Gracias Xime, qué paz.', 'Se siente la luz violeta 🙏']],
      ['Preguntas abiertas: la riqueza está en ti · demo', 3, 24, ['Hola a todas, conectada desde Bogotá ✨', '¿Cómo aplico esto con deudas?', 'Me llevo mucho para esta semana. ¡Gracias!']],
    ] as const) {
      const start = at(back, 19, 0), end = new Date(start.getTime() + 62 * 60_000);
      const [s] = await sql<{ id: number }[]>`insert into live_sessions (title, description, host_id, status, mode, started_at, ended_at, peak_viewers, created_at)
        values (${title}, 'Práctica guiada y preguntas abiertas', ${host}, 'ended', 'camera', ${start.toISOString()}, ${end.toISOString()}, ${peak}, ${start.toISOString()}) returning id`;
      await run('live.joined', { sessionId: s!.id }, new Date(start.getTime() + 3 * 60_000));
      for (const [j, m] of chat.entries())
        await sql`insert into live_messages (session_id, user_id, body, kind, created_at) values (${s!.id}, ${j === 1 && staff.equipo ? staff.equipo : u.id}, ${m}, ${m.includes('?') ? 'question' : 'msg'}, ${new Date(start.getTime() + (6 + j * 14) * 60_000).toISOString()})`;
    }
  }

  // 6) notificaciones del sistema (logros y novedades)
  const got = await sql<{ title: string; earned_at: Date }[]>`select a.title, ua.earned_at from user_achievements ua join achievements a on a.key = ua.key where ua.subject = ${sub} order by ua.earned_at desc limit 4`;
  for (const [k, a] of got.entries())
    await sql`insert into notifications (user_id, kind, title, body, href, read_at, created_at) values (${u.id}, 'system', ${'Nuevo logro: ' + a.title}, 'Lo ves en Mi camino, en Logros.', '/camino#logros', ${k === 0 ? null : new Date(a.earned_at).toISOString()}, ${new Date(a.earned_at).toISOString()})`;
  await sql`insert into notifications (user_id, kind, title, body, href, created_at) values (${u.id}, 'practice', 'Nueva clase en vivo grabada', 'Preguntas abiertas: la riqueza está en ti ya está disponible.', '/en-vivo', now() - interval '2 days')`;

  // 7) las compañeras de círculo (las otras cuentas de demo) practican Fuegos hoy, para que el círculo se vea vivo.
  //    Idempotente por día: correr el script dos veces el mismo día no les suma dos veces.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  if (fuegos)
    for (const [k, who] of Object.values(staff).entries()) {
      const s2 = `u:${who}`, w = 9 * 60 + k * 240, ts = new Date(Date.now() - (40 + k * 25) * 60_000);
      await sql.begin(async (tx) => {
        const [e] = await tx<{ id: number }[]>`insert into events (subject, name, props, idempotency_key, ts) values (${s2}, 'media.progress',
          ${tx.json({ lessonId: fuegos.id, courseId: fuegos.course_id, verified: w, watched: w, backfill: true })}, ${`${s2}:demo-circle:${today}`}, ${ts.toISOString()})
          on conflict (idempotency_key) do nothing returning id`;
        if (!e) return;
        await processEvent(tx as never, redis, { id: e.id, subject: s2, name: 'media.progress', props: { lessonId: fuegos.id, courseId: fuegos.course_id, verified: w, watched: w, backfill: true }, ts });
        await tx`update events set processed_at = now() where id = ${e.id}`;
      });
    }

  // 8) círculo de esta semana con las cuentas de demo que aceptaron círculos
  const [{ wk }] = (await sql<{ wk: string }[]>`select to_char(date_trunc('week', (now() at time zone 'America/Bogota'))::date, 'YYYY-MM-DD') wk`) as unknown as [{ wk: string }];
  let [circle] = await sql<{ id: number }[]>`select id from circles where week_start = ${wk} order by id limit 1`;
  if (!circle) [circle] = await sql<{ id: number }[]>`insert into circles (week_start, name, size) values (${wk}, 'Círculo Índigo', 0) returning id`;
  await sql`insert into circle_members (circle_id, user_id, seconds)
    select ${circle!.id}, u.id, coalesce((select sum(d.seconds) from practice_days d where d.subject = 'u:' || u.id and d.day >= ${wk}::date), 0)::int
    from users u where u.circles_opt_in and u.is_test on conflict (circle_id, user_id) do update set seconds = excluded.seconds`;
  await sql`update circles set size = (select count(*) from circle_members where circle_id = ${circle!.id}) where id = ${circle!.id}`;
  for (const m of await sql<{ user_id: string; seconds: number }[]>`select user_id, seconds from circle_members where circle_id = ${circle!.id}`)
    await redis.zadd(`circle:${circle!.id}`, m.seconds, m.user_id);

  const [st] = await sql`select s.xp, s.level, l.name level_name, s.days_practiced, s.current_run, s.best_run,
      (select count(*) from lesson_progress where user_id = ${u.id} and completed_at is not null)::int completadas,
      (select count(*) from lessons where course_id in (select course_id from enrollments where user_id = ${u.id}))::int total,
      (select count(*) from user_achievements where subject = ${sub})::int logros, (select count(*) from achievements)::int logros_total,
      (select count(*) from xp_ledger where subject = ${sub} and source = 'course_complete')::int cursos,
      (select count(*) from practice_days where subject = ${sub} and goal_met)::int metas,
      (select count(*) from xp_ledger where subject = ${sub} and source = 'day_complete')::int dias_completos
    from subject_stats s left join levels l on l.level = s.level where s.subject = ${sub}`;
  console.log(`alumna@demo.test · ${evs} eventos procesados · ${completed} clases completadas en el plan`);
  console.log(st);
}

main()
  .then(async () => {
    await sql.end();
    redis.disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await sql.end();
    redis.disconnect();
    process.exit(1);
  });
