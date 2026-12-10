import { randomUUID } from 'node:crypto';
import { can } from '@/lib/roles';
import { dropPeer, getSession, peerCount, publish, touchPeer, type LiveSignal } from '@/server/live';
import { ensureHub, hub } from '@/server/realtime';
import { currentUser } from '@/server/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * SSE de una transmisión. Cada pestaña recibe un peerId.
 *   hello      { peerId, host }       quién soy en esta sesión
 *   signal     oferta / respuesta / ICE dirigidas a mí
 *   join/leave (solo al anfitrión)    alguien entró o salió: abre o cierra su conexión WebRTC
 *   host-ready (a quien mira)         el anfitrión (re)conectó: vuelve a pedir la señal
 *   chat, chat-update, react, state, media, viewers
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const u = await currentUser();
  if (!u) return new Response('Sin sesión', { status: 401 });
  const s = id ? await getSession(id) : null;
  if (!s) return new Response('No existe', { status: 404 });
  await ensureHub();
  const peerId = randomUUID().slice(0, 12);
  const isHost = s.hostId === u.id && can(u.role, 'live.host');
  const enc = new TextEncoder();
  const cleanup: (() => void)[] = [];

  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (event: string, data: unknown) => {
        try {
          ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {}
      };
      send('hello', { peerId, host: isHost });
      const on = (d: LiveSignal) => {
        switch (d.t) {
          case 'signal':
            if (d.to === peerId) send('signal', d);
            break;
          case 'join':
          case 'leave':
            if (isHost && d.from !== peerId) send(d.t, d);
            break;
          case 'host-ready':
            if (!isHost) send('host-ready', d);
            break;
          default:
            send(d.t, d);
        }
      };
      hub.on(`l:${id}`, on);
      cleanup.push(() => hub.off(`l:${id}`, on));

      if (s.status === 'live') {
        await touchPeer(id, peerId);
        if (isHost) await publish({ s: id, t: 'host-ready', from: peerId });
        else await publish({ s: id, t: 'join', from: peerId, name: u.name.split(' ')[0]! });
      }
      let last = -1;
      const beat = async () => {
        if (s.status === 'live') await touchPeer(id, peerId);
        const n = await peerCount(id);
        if (n !== last) send('viewers', { n }), (last = n);
      };
      await beat();
      const t = setInterval(() => void beat().catch(() => {}), 10_000);
      const ping = setInterval(() => {
        try {
          ctrl.enqueue(enc.encode(': ping\n\n'));
        } catch {}
      }, 20_000);
      cleanup.push(
        () => clearInterval(t),
        () => clearInterval(ping),
        () => void dropPeer(id, peerId).catch(() => {}),
        () => void publish({ s: id, t: 'leave', from: peerId }).catch(() => {}),
      );
      req.signal.addEventListener('abort', () => {
        cleanup.splice(0).forEach((f) => f());
        try {
          ctrl.close();
        } catch {}
      });
    },
    cancel() {
      cleanup.splice(0).forEach((f) => f());
    },
  });
  return new Response(stream, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' } });
}
