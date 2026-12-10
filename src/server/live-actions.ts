'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { sql } from '@/db';
import { can } from '@/lib/roles';
import { emit } from './events';
import { getSession, publish, type LiveMessage } from './live';
import { rateLimit } from './redis';
import { currentUser } from './session';

type R<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

const Start = z.object({
  title: z.string().trim().min(3, 'Ponle un título a la clase.').max(120),
  description: z.string().trim().max(500).default(''),
  mode: z.enum(['camera', 'embed']),
  embedUrl: z.string().trim().max(400).optional(),
});

/** YouTube / Vimeo en vivo → URL de embed permitida por la CSP. */
function toEmbed(url: string) {
  try {
    const u = new URL(url);
    const yt = u.hostname.includes('youtu') ? (u.searchParams.get('v') ?? u.pathname.split('/').filter(Boolean).pop()) : null;
    if (yt && /^[\w-]{6,20}$/.test(yt)) return `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0`;
    const ev = u.pathname.match(/event\/(\d+)/);
    if (u.hostname.endsWith('vimeo.com') && ev) return `https://vimeo.com/event/${ev[1]}/embed`;
    const vid = u.pathname.match(/(\d{6,})/);
    if (u.hostname.endsWith('vimeo.com') && vid) return `https://player.vimeo.com/video/${vid[1]}?autoplay=1`;
  } catch {}
  return null;
}

export async function startLive(input: z.input<typeof Start>): Promise<R<{ id: number }>> {
  const u = await currentUser();
  if (!u || !can(u.role, 'live.host')) return { ok: false, error: 'Solo la administración puede abrir una transmisión.' };
  const v = Start.safeParse(input);
  if (!v.success) return { ok: false, error: v.error.issues[0]?.message ?? 'Datos no válidos.' };
  let embed: string | null = null;
  if (v.data.mode === 'embed') {
    embed = toEmbed(v.data.embedUrl ?? '');
    if (!embed) return { ok: false, error: 'Pega el enlace de la transmisión de YouTube o Vimeo.' };
  }
  // una sola transmisión abierta a la vez: cierra cualquier otra que haya quedado colgada
  await sql`update live_sessions set status = 'ended', ended_at = now() where status = 'live'`;
  const [s] = await sql<{ id: number }[]>`
    insert into live_sessions (title, description, host_id, status, mode, embed_url, started_at)
    values (${v.data.title}, ${v.data.description}, ${u.id}, 'live', ${v.data.mode}, ${embed}, now()) returning id`;
  // aviso a todas las cuentas (campana + SSE)
  await sql`insert into notifications (user_id, kind, title, body, href)
    select id, 'system', ${'En vivo: ' + v.data.title}, 'La clase acaba de empezar. Entra cuando quieras.', ${'/en-vivo/' + s!.id} from users where id <> ${u.id}`;
  await publish({ s: 0, t: 'state', status: 'live' });
  revalidatePath('/', 'layout');
  return { ok: true, data: { id: s!.id } };
}

export async function endLive(id: number): Promise<R> {
  const u = await currentUser();
  const s = await getSession(id);
  if (!u || !s || (s.hostId !== u.id && !can(u.role, 'live.host'))) return { ok: false, error: 'No puedes cerrar esta transmisión.' };
  await sql`update live_sessions set status = 'ended', ended_at = now() where id = ${id}`;
  await publish({ s: id, t: 'state', status: 'ended' });
  await publish({ s: 0, t: 'state', status: 'ended' });
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Estado de cámara / micrófono / pantalla del anfitrión, para que quien mira vea "micrófono apagado", etc. */
export async function setLiveMedia(id: number, m: { cam: boolean; mic: boolean; screen: boolean }): Promise<R> {
  const u = await currentUser();
  const s = await getSession(id);
  if (!u || !s || s.hostId !== u.id) return { ok: false, error: 'Sin permiso.' };
  await publish({ s: id, t: 'media', cam: !!m.cam, mic: !!m.mic, screen: !!m.screen });
  return { ok: true };
}

const Msg = z.object({ id: z.number().int().positive(), body: z.string().trim().min(1).max(500), question: z.boolean().optional() });

export async function sendLiveMessage(input: z.infer<typeof Msg>): Promise<R<LiveMessage>> {
  const u = await currentUser();
  if (!u) return { ok: false, error: 'Entra para escribir en el chat.' };
  const v = Msg.safeParse(input);
  if (!v.success) return { ok: false, error: 'El mensaje está vacío o es muy largo.' };
  if (!(await rateLimit(`lchat:${u.id}`, 6, 10))) return { ok: false, error: 'Vas muy rápido. Espera un momento.' };
  const s = await getSession(v.data.id);
  if (!s || s.status !== 'live') return { ok: false, error: 'La transmisión ya terminó.' };
  const [m] = await sql<{ id: number; created_at: Date }[]>`
    insert into live_messages (session_id, user_id, body, kind) values (${s.id}, ${u.id}, ${v.data.body}, ${v.data.question ? 'question' : 'msg'}) returning id, created_at`;
  const msg: LiveMessage = { id: m!.id, body: v.data.body, kind: v.data.question ? 'question' : 'msg', createdAt: m!.created_at, userId: u.id, name: u.name, role: u.role, badge: u.staffBadge };
  await publish({ s: s.id, t: 'chat', msg });
  return { ok: true, data: msg };
}

/** Fijar o quitar un mensaje (administración y equipo). */
export async function moderateMessage(sessionId: number, messageId: number, action: 'pin' | 'unpin' | 'remove'): Promise<R> {
  const u = await currentUser();
  if (!u || !can(u.role, 'live.moderate')) return { ok: false, error: 'Sin permiso para moderar.' };
  const kind = action === 'pin' ? 'pinned' : action === 'remove' ? 'removed' : 'msg';
  if (action === 'pin') await sql`update live_messages set kind = 'msg' where session_id = ${sessionId} and kind = 'pinned'`;
  await sql`update live_messages set kind = ${kind} where id = ${messageId} and session_id = ${sessionId}`;
  await publish({ s: sessionId, t: 'chat-update', id: messageId, kind });
  return { ok: true };
}

const EMOJI = ['❤️', '✨', '🙏', '👏', '🔥'];
export async function reactLive(id: number, emoji: string): Promise<R> {
  const u = await currentUser();
  if (!u || !EMOJI.includes(emoji)) return { ok: false, error: 'No válido.' };
  if (!(await rateLimit(`lreact:${u.id}`, 12, 10))) return { ok: true };
  await publish({ s: id, t: 'react', emoji });
  return { ok: true };
}

/** Quien acompaña la clase suma XP una vez por sesión (el motor del worker lo decide; aquí solo se registra el evento). */
export async function markAttended(id: number): Promise<R> {
  const u = await currentUser();
  const s = await getSession(id);
  if (!u || !s || s.status !== 'live' || s.hostId === u.id) return { ok: true };
  await sql.begin((tx) => emit(tx, `u:${u.id}`, 'live.joined', { sessionId: id }, `u:${u.id}:live:${id}`));
  return { ok: true };
}
