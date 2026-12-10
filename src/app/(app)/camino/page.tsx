import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LevelRing } from '@/components/game/level-ring';
import { MissionsCard } from '@/components/game/missions';
import { Eyebrow, Title } from '@/components/rayo/title';
import { Ticker } from '@/components/sin/motion';
import { Icon, Tag, btn } from '@/components/sin/ui';
import { getGame, getGameMini } from '@/server/game';
import { currentUser } from '@/server/session';
import { getWeeklyStreak } from '@/server/social';

export const metadata: Metadata = { title: 'Mi camino' };

const ICON: Record<string, string> = {
  days_practiced: 'calendar_month',
  lessons_completed: 'play_circle',
  notes: 'edit_note',
  course_completed: 'workspace_premium',
  goal_days: 'track_changes',
  run_days: 'local_fire_department',
  comments: 'forum',
  live_sessions: 'live_tv',
  day_complete: 'task_alt',
};

/** Recorrido de las 10 etapas como un sendero que sube: nodos hechos en oro, el actual con halo, los siguientes en contorno. */
function Trail({ levels, current, pct }: { levels: { level: number; name: string; threshold: number; unlockLabel: string | null }[]; current: number; pct: number }) {
  const W = 1000;
  const H = 260;
  const pts = levels.map((_, i) => {
    const t = i / Math.max(1, levels.length - 1);
    return { x: 50 + t * (W - 100), y: H - 60 - t * 120 - Math.sin(t * Math.PI * 3) * 34 };
  });
  const d = pts.map((p, i) => (i === 0 ? `M${p.x},${p.y}` : `S${(pts[i - 1]!.x + p.x) / 2},${p.y} ${p.x},${p.y}`)).join(' ');
  const ci = Math.max(0, current - 1);
  // largo del tramo recorrido: hasta el nodo actual + la fracción hacia el siguiente
  const doneFrac = (ci + (current < levels.length ? pct : 0)) / Math.max(1, levels.length - 1);
  return (
    <div className="trail" role="list" aria-label="Etapas del camino">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" className="trail-svg">
        <defs>
          <linearGradient id="trail-g" x1="0" x2="1">
            <stop offset="0" stopColor="#d6b27a" />
            <stop offset="0.5" stopColor="#7a6cf0" />
            <stop offset="1" stopColor="#f196ce" />
          </linearGradient>
        </defs>
        <path d={d} className="trail-base" pathLength={1} />
        <path d={d} className="trail-done" pathLength={1} style={{ strokeDasharray: `${doneFrac} 1` }} />
      </svg>
      {levels.map((l, i) => {
        const state = l.level < current ? 'done' : l.level === current ? 'cur' : 'next';
        return (
          <div key={l.level} role="listitem" className="trail-node" data-state={state} style={{ left: `${(pts[i]!.x / W) * 100}%`, top: `${(pts[i]!.y / H) * 100}%` }}>
            <span className="tn-dot tnum">{state === 'done' ? <Icon name="check" size={16} /> : l.level}</span>
            <span className="tn-label">
              <b>{l.name}</b>
              <span className="tnum">{l.threshold.toLocaleString('es-CO')} XP</span>
              {l.unlockLabel && (
                <span className="tn-unlock">
                  <Icon name={state === 'done' ? 'lock_open' : 'lock'} size={12} /> {l.unlockLabel}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default async function Camino() {
  const user = await currentUser();
  if (!user) redirect('/entrar?next=/camino');
  const sub = `u:${user.id}`;
  const [g, mini, streak] = await Promise.all([getGame(sub, user.dailyGoalMin, user.timezone), getGameMini(sub, user.dailyGoalMin, user.timezone), getWeeklyStreak(sub, user.timezone, user.hideStreak)]);
  const { stats } = g;
  const span = stats.nextThreshold !== null ? stats.nextThreshold - stats.levelFloor : 0;
  const pct = stats.nextThreshold !== null ? (stats.xp - stats.levelFloor) / Math.max(1, span) : 1;
  const next = g.levels.find((l) => l.level === stats.level + 1);
  const earned = g.achievements.filter((a) => a.earnedAt);
  // el logro más cercano a cumplirse: "el siguiente paso" (efecto meta cercana, sin presión de tiempo)
  const closest = g.achievements.filter((a) => !a.earnedAt).sort((a, b) => b.current / b.goal - a.current / a.goal)[0];
  const maxDay = Math.max(20, ...g.week.map((d) => d.xp));
  const todayMin = Math.floor(stats.todaySeconds / 60);
  const goalMin = Math.round(stats.goalSeconds / 60);

  return (
    <div className="page-pad camino">
      <header className="cm-hero">
        <div className="cm-hero-copy">
          <Eyebrow>Mi camino</Eyebrow>
          <Title className="t-page" text={`Etapa ${stats.level} ·`} em={`${stats.levelName}.`} />
          <p className="t-body-l c-variant" style={{ maxWidth: 520 }}>
            {next ? (
              <>
                Te faltan <b className="c-on tnum">{(stats.nextThreshold! - stats.xp).toLocaleString('es-CO')} XP</b> para llegar a <b className="c-on">{next.name}</b>
                {next.unlockLabel ? <>, que abre «{next.unlockLabel}».</> : '.'}
              </>
            ) : (
              'Llegaste a la última etapa del camino. Lo que sigue es profundizar.'
            )}
          </p>
          <div className="cm-xpbar" aria-label={`${Math.round(pct * 100)}% de la etapa`}>
            <span style={{ transform: `scaleX(${Math.max(0.015, pct)})` }} />
          </div>
          <div className="cm-xpmeta tnum">
            <span>{stats.levelFloor.toLocaleString('es-CO')}</span>
            <span>
              <b>
                <Ticker value={stats.xp} />
              </b>{' '}
              XP en total
            </span>
            <span>{stats.nextThreshold?.toLocaleString('es-CO') ?? '—'}</span>
          </div>
        </div>
        <div className="cm-hero-ring">
          <LevelRing value={pct} size={168} stroke={6} label={`Etapa ${stats.level}, ${Math.round(pct * 100)}%`}>
            <span className="cm-ring-n tnum">{stats.level}</span>
            <span className="cm-ring-l">etapa</span>
          </LevelRing>
        </div>
      </header>

      <div className="cm-grid">
        <MissionsCard initial={mini} />

        <div className="card cm-today">
          <span className="t-overline c-variant">Hoy</span>
          <div className="cm-goal">
            <LevelRing value={stats.todaySeconds / Math.max(1, stats.goalSeconds)} size={92} stroke={5}>
              <span className="cm-goal-n tnum">{todayMin}</span>
              <span className="cm-goal-l">de {goalMin} min</span>
            </LevelRing>
            <div className="stack" style={{ gap: 6 }}>
              <b className="t-card">{todayMin >= goalMin ? 'Meta del día cumplida' : todayMin > 0 ? 'Vas en camino' : 'Tu meta de hoy'}</b>
              <span className="t-body-m c-variant">{todayMin >= goalMin ? 'Lo que practiques de más también suma.' : `Practica ${goalMin - todayMin} min más para cumplirla.`}</span>
            </div>
          </div>
          <div className="cm-mini-stats">
            <span>
              <Icon name="local_fire_department" fill /> <b className="tnum">{streak.hidden ? '—' : streak.weeks}</b> {streak.weeks === 1 ? 'semana seguida' : 'semanas seguidas'}
            </span>
            <span>
              <Icon name="calendar_month" fill /> <b className="tnum">{streak.totalDays}</b> días de práctica
            </span>
          </div>
        </div>

        <div className="card cm-week">
          <div className="row-c" style={{ justifyContent: 'space-between' }}>
            <span className="t-overline c-variant">Últimos 7 días</span>
            <span className="t-label-m tnum">
              <b>{g.weekXp}</b> XP
            </span>
          </div>
          <div className="xp-bars" role="img" aria-label={`XP por día: ${g.week.map((d) => `${d.label} ${d.xp}`).join(', ')}`}>
            {g.week.map((d) => (
              <div key={d.day} className="xp-bar" data-today={d.today}>
                <span className="xp-val tnum">{d.xp || ''}</span>
                <span className="xp-col">
                  <span style={{ transform: `scaleY(${d.xp / maxDay})` }} />
                </span>
                <span className="xp-day">{d.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <section aria-labelledby="sendero">
        <div className="section-h">
          <Title as="h2" id="sendero" className="t-modal" text="El" em="sendero" />
          <span className="t-label-m c-variant">10 etapas · cada una abre algo nuevo</span>
        </div>
        <div className="card cm-trail-card">
          <Trail levels={g.levels} current={stats.level} pct={pct} />
        </div>
      </section>

      <section id="logros" style={{ scrollMarginTop: 80 }}>
        <div className="section-h">
          <Title as="h2" className="t-modal" text="Tus" em="logros" />
          <span className="t-label-m c-variant tnum">
            {earned.length} de {g.achievements.length}
          </span>
        </div>
        {closest && (
          <div className="card cm-next">
            <span className="cm-next-ico">
              <Icon name={ICON[closest.type] ?? 'emoji_events'} fill size={26} />
            </span>
            <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
              <span className="t-overline c-variant">El más cercano</span>
              <b className="t-card">{closest.title}</b>
              <span className="t-body-m c-variant">{closest.description}</span>
              <div className="ach-bar">
                <span style={{ transform: `scaleX(${closest.current / closest.goal})` }} />
              </div>
            </div>
            <span className="cm-next-n tnum">
              {closest.current}
              <small>/{closest.goal}</small>
            </span>
          </div>
        )}
        <div className="ach-grid">
          {g.achievements.map((a) => (
            <div key={a.key} className="ach" data-earned={!!a.earnedAt}>
              <span className="ach-medal">
                <Icon name={a.earnedAt ? (ICON[a.type] ?? 'emoji_events') : 'lock'} fill size={a.earnedAt ? 26 : 20} />
              </span>
              <b>{a.title}</b>
              <span className="ach-desc">{a.description}</span>
              {a.earnedAt ? (
                <span className="ach-foot">
                  <Tag tone="primary">+{a.xp} XP</Tag>
                  <span className="t-label-s c-variant">{new Date(a.earnedAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}</span>
                </span>
              ) : (
                <span className="ach-foot">
                  <span className="ach-bar">
                    <span style={{ transform: `scaleX(${a.current / a.goal})` }} />
                  </span>
                  <span className="t-label-s c-variant tnum">
                    {a.current}/{a.goal}
                  </span>
                </span>
              )}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="reglas">
        <div className="section-h">
          <Title as="h2" id="reglas" className="t-modal" text="Cómo se" em="gana XP" />
        </div>
        <div className="cm-rules">
          <div className="card pad">
            <ul className="rules">
              {g.rules.map((r) => (
                <li key={r.key}>
                  <span>{r.label}</span>
                  <b className="tnum">+{r.amount}</b>
                </li>
              ))}
            </ul>
          </div>
          <div className="card pad cm-pact">
            <Icon name="spa" fill size={28} className="c-primary" />
            <b className="t-card" style={{ marginTop: 10 }}>
              Un camino, no un casino
            </b>
            <ul className="pact">
              <li>Nada es al azar: siempre sabes cuánto y por qué ganas.</li>
              <li>La racha es semanal y se puede pausar. Un mal día no borra nada.</li>
              <li>Los topes diarios premian la constancia, no las maratones.</li>
              <li>Puedes ocultar tu racha cuando quieras, desde tu perfil.</li>
            </ul>
            <Link href="/perfil#ajustes" className={btn('outlined', 'sm')} style={{ marginTop: 16, alignSelf: 'flex-start' }}>
              Ajustar mi meta diaria
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
