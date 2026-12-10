import 'server-only';
import { sql } from '@/db';

export type LiveSession = {
  id: number; title: string; description: string; status: 'scheduled' | 'live' | 'ended'; mode: 'camera' | 'embed'; embedUrl: string | null;
  hostId: string; hostName: string; startedAt: Date | null; endedAt: Date | null; peakViewers: number; messages: number;
};
export type LiveMessage = { id: number; body: string; kind: string; createdAt: Date; userId: string; name: string; role: string; badge: string | null };

/** ¿Hay una transmisión abierta ahora? (la más reciente; si quedó colgada más de 6 h, no cuenta) */
export async function liveNow() {
  const [r] = await sql<{ id: number; title: string }[]>`
    select id, title from live_sessions where status = 'live' and started_at > now() - interval '6 hours' order by started_at desc limit 1`;
  return r ?? null;
}

const SESSION_COLS = sql`s.id, s.title, s.description, s.status, s.mode, s.embed_url "embedUrl", s.host_id "hostId", u.name "hostName",
  s.started_at "startedAt", s.ended_at "endedAt", s.peak_viewers "peakViewers", (select count(*)::int from live_messages m where m.session_id = s.id) messages`;

export async function getSession(id: number) {
  const [s] = await sql<LiveSession[]>`select ${SESSION_COLS} from live_sessions s join users u on u.id = s.host_id where s.id = ${id}`;
  return s ?? null;
}

export async function pastSessions(limit = 12) {
  return sql<LiveSession[]>`select ${SESSION_COLS} from live_sessions s join users u on u.id = s.host_id where s.status = 'ended' order by s.started_at desc nulls last limit ${limit}`;
}

export async function getMessages(sessionId: number, limit = 200) {
  const rows = await sql<LiveMessage[]>`
    select m.id, m.body, m.kind, m.created_at "createdAt", m.user_id "userId", u.name, u.role, u.staff_badge badge
    from live_messages m join users u on u.id = m.user_id where m.session_id = ${sessionId} and m.kind <> 'removed'
    order by m.id desc limit ${limit}`;
  return rows.reverse();
}

/* ─────────── tiempo real: un solo canal Postgres 'live' (NOTIFY), repartido por sesión en el hub ─────────── */

export type LiveSignal =
  | { s: number; t: 'join'; from: string; name: string }
  | { s: number; t: 'leave'; from: string }
  | { s: number; t: 'host-ready'; from: string }
  | { s: number; t: 'signal'; from: string; to: string; kind: 'offer' | 'answer' | 'ice'; data: unknown }
  | { s: number; t: 'chat'; msg: LiveMessage }
  | { s: number; t: 'chat-update'; id: number; kind: string }
  | { s: number; t: 'react'; emoji: string }
  | { s: number; t: 'state'; status: string }
  | { s: number; t: 'media'; cam: boolean; mic: boolean; screen: boolean };

/** NOTIFY tiene tope de 8 000 bytes: una oferta SDP de audio+video cabe de sobra (~3–5 KB). */
export async function publish(sig: LiveSignal) {
  const p = JSON.stringify(sig);
  if (p.length > 7900) throw new Error('señal demasiado grande');
  await sql`select pg_notify('live', ${p})`;
}

/* presencia: quién está conectado a la sesión (zset con latido) */
import { redis } from './redis';
const PEERS = (id: number) => `live:${id}:peers`;
const WINDOW = 45_000;
export async function touchPeer(id: number, peer: string) {
  await redis.zadd(PEERS(id), Date.now(), peer);
  await redis.zremrangebyscore(PEERS(id), 0, Date.now() - WINDOW);
  await redis.expire(PEERS(id), 3600);
  const n = await redis.zcard(PEERS(id));
  await sql`update live_sessions set peak_viewers = greatest(peak_viewers, ${n}) where id = ${id} and status = 'live'`;
  return n;
}
export async function dropPeer(id: number, peer: string) {
  await redis.zrem(PEERS(id), peer);
}
export async function peerCount(id: number) {
  return redis.zcount(PEERS(id), Date.now() - WINDOW, '+inf');
}

/** STUN público + TURN propio si está configurado (sin TURN, algunas redes corporativas no conectan). */
export function iceServers(): RTCIceServer[] {
  const list: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URL) list.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  return list;
}
