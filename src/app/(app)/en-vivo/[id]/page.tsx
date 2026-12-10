import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { LiveStage } from '@/components/live/stage';
import { Icon, btn } from '@/components/sin/ui';
import { can } from '@/lib/roles';
import { getMessages, getSession, iceServers } from '@/server/live';
import { currentUser } from '@/server/session';

export const metadata: Metadata = { title: 'En vivo' };
export const dynamic = 'force-dynamic';

export default async function Sala({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) redirect(`/entrar?next=/en-vivo/${id}`);
  const s = await getSession(Number(id) || 0);
  if (!s) notFound();
  const messages = await getMessages(s.id);
  const isHost = s.hostId === user.id && can(user.role, 'live.host');
  return (
    <div className="page-pad live-page">
      <div className="row-c" style={{ justifyContent: 'space-between', marginBottom: 16, gap: 12 }}>
        <Link href="/en-vivo" className={btn('plain', 'sm')}>
          <Icon name="arrow_back" /> En vivo
        </Link>
        {s.status === 'ended' && <span className="t-label-m c-variant">Transmisión terminada · chat guardado</span>}
      </div>
      <LiveStage
        key={`${s.id}-${s.status}`}
        session={{ id: s.id, title: s.title, description: s.description, mode: s.mode, embedUrl: s.embedUrl, hostName: s.hostName, startedAt: s.startedAt ? new Date(s.startedAt).toISOString() : null }}
        me={{ id: user.id, name: user.name, role: user.role }}
        isHost={isHost && s.status === 'live'}
        initialMessages={messages}
        ice={iceServers()}
        ended={s.status !== 'live'}
      />
    </div>
  );
}
