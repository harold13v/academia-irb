import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LiveWatcher, StartLiveForm } from '@/components/live/start-form';
import { Eyebrow, Title } from '@/components/rayo/title';
import { Empty, Icon } from '@/components/sin/ui';
import { can } from '@/lib/roles';
import { liveNow, pastSessions } from '@/server/live';
import { currentUser } from '@/server/session';

export const metadata: Metadata = { title: 'En vivo' };

const fmtDate = (d: Date | null) => (d ? new Date(d).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }) : '');
const minutes = (a: Date | null, b: Date | null) => (a && b ? Math.max(1, Math.round((+new Date(b) - +new Date(a)) / 60000)) : 0);

export default async function EnVivo() {
  const user = await currentUser();
  if (!user) redirect('/entrar?next=/en-vivo');
  const live = await liveNow();
  if (live) redirect(`/en-vivo/${live.id}`);
  const past = await pastSessions();
  const host = can(user.role, 'live.host');
  return (
    <div className="page-pad" style={{ maxWidth: 1180 }}>
      <LiveWatcher />
      <div className="stack" style={{ gap: 12, margin: '8px 0 32px' }}>
        <Eyebrow>Practicar juntas, en tiempo real</Eyebrow>
        <Title className="t-page" text="Clases" em="en vivo." />
        <p className="t-body-l c-variant" style={{ maxWidth: 620 }}>
          Cuando Ximena o el equipo abran una sala, aparece aquí y te llega un aviso. Entras con un toque, ves la clase y escribes en el chat.
        </p>
      </div>

      <div className="live-land">
        <div className="card live-idle">
          <span className="live-idle-art" aria-hidden="true">
            <span />
            <span />
            <span />
            <Icon name="live_tv" fill size={34} />
          </span>
          <b className="t-card">No hay ninguna transmisión ahora</b>
          <p className="t-body-m c-variant">Esta página se actualiza sola: si empieza una clase, entras directo.</p>
        </div>
        {host && <StartLiveForm />}
      </div>

      <section aria-labelledby="pasadas">
        <div className="section-h">
          <Title as="h2" id="pasadas" className="t-modal" text="Clases" em="anteriores" />
        </div>
        {past.length ? (
          <div className="live-past">
            {past.map((s) => (
              <Link key={s.id} href={`/en-vivo/${s.id}`} className="card interactive live-past-card">
                <span className="lp-thumb" aria-hidden="true">
                  <Icon name={s.mode === 'embed' ? 'smart_display' : 'videocam'} fill size={26} />
                </span>
                <span className="stack" style={{ gap: 4, minWidth: 0 }}>
                  <b className="t-card clamp1">{s.title}</b>
                  <span className="t-label-m c-variant">
                    {fmtDate(s.startedAt)} · {minutes(s.startedAt, s.endedAt)} min · {s.peakViewers} personas · {s.messages} mensajes
                  </span>
                </span>
                <Icon name="chevron_right" />
              </Link>
            ))}
          </div>
        ) : (
          <div className="card">
            <Empty icon="live_tv" title="Aún no hay clases en vivo">
              Cuando termine la primera, su chat queda guardado aquí.
            </Empty>
          </div>
        )}
      </section>
    </div>
  );
}
