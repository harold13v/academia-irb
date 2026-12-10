import { z } from 'zod';
import { getSession, publish } from '@/server/live';
import { rateLimit } from '@/server/redis';
import { currentUser } from '@/server/session';

export const runtime = 'nodejs';

const In = z.object({ from: z.string().min(4).max(40), to: z.string().min(4).max(40), kind: z.enum(['offer', 'answer', 'ice']), data: z.unknown() });

/** Reenvía una señal WebRTC (oferta, respuesta o candidato ICE) a otra pestaña de la misma transmisión. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const u = await currentUser();
  if (!u) return new Response('Sin sesión', { status: 401 });
  if (!(await rateLimit(`sig:${u.id}`, 600, 60))) return new Response('Demasiadas señales', { status: 429 });
  const v = In.safeParse(await req.json().catch(() => null));
  if (!v.success) return new Response('Señal no válida', { status: 400 });
  const s = await getSession(id);
  if (!s || s.status !== 'live') return new Response('La transmisión no está abierta', { status: 409 });
  // solo el anfitrión ofrece; quien mira solo responde y manda candidatos
  if (v.data.kind === 'offer' && s.hostId !== u.id) return new Response('Solo el anfitrión ofrece', { status: 403 });
  await publish({ s: id, t: 'signal', from: v.data.from, to: v.data.to, kind: v.data.kind, data: v.data.data });
  return new Response(null, { status: 204 });
}
