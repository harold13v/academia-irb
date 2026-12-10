'use client';

import * as Tabs from '@radix-ui/react-tabs';
import { AnimatePresence, m } from 'motion/react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { fmt } from '@/lib/fmt';
import type { Delta } from '../live';
import { useLive, useLiveChannels } from '../live';
import { useLessonCtx } from '../lesson/context';
import { ReminderSheet } from '../sin/reminder';
import { UserMenu, useShell } from '../sin/shell';
import { StreakPill } from '../sin/streak';
import { ThemeToggle } from '../theme-toggle';
import { ClassRow } from '../sin/syllabus';
import { useUnread } from '../sin/notifications';
import { CoverArt, Icon, Isotype, Progress, btn } from '../sin/ui';
import { AskDock, AskPanel } from './ask';
import { Comments } from './comments';
import { VideoCard } from './media';
import { daysLeft, EVENT, ics, LessonLink, trackReg, useLessonNav, useRegHref } from './nav';
import { Resources } from './resources';
import type { OutlineView, PlayerUser, Prog } from './types';

/* ───────────── temario de la clase (panel Clases y drawer móvil) ───────────── */

function ClassList({ outline, progress, onPick }: { outline: OutlineView; progress: Prog; onPick?: () => void }) {
  const { lesson, done } = useLessonCtx();
  let n = 0;
  const prog = { ...progress, [lesson.id]: { ...(progress[lesson.id] ?? { positionS: 0, percent: 0 }), completed: done } };
  return (
    <div className="stack" style={{ gap: 2 }}>
      {outline.modules.map((mod) => (
        <div key={mod.id}>
          {outline.modules.length > 1 && (
            <p className="t-overline c-variant" style={{ padding: '12px 8px 4px' }}>
              {mod.title}
            </p>
          )}
          {mod.lessons.map((l) => {
            n++;
            const cur = l.id === lesson.id;
            const row = <ClassRow n={n} l={l} cover={outline.cover} p={prog[l.id]} current={cur} locked={lesson.locked && !l.isFree} />;
            return cur ? (
              <div key={l.id} onClick={onPick}>
                {row}
              </div>
            ) : (
              <LessonLink key={l.id} href={`${lesson.basePath}/${l.slug}`} onClick={onPick} style={{ display: 'block' }}>
                {row}
              </LessonLink>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function CourseProgressHead({ outline, progress }: { outline: OutlineView; progress: Prog }) {
  const { lesson, done } = useLessonCtx();
  const count = Object.entries(progress).filter(([id, p]) => Number(id) !== lesson.id && p.completed).length + (done ? 1 : 0);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row-c" style={{ justifyContent: 'space-between' }}>
        <b className="t-label-l">Progreso del curso</b>
        <span className="t-label-m c-variant tnum">
          {count}/{outline.count}
        </span>
      </div>
      <Progress value={count / Math.max(1, outline.count)} label="Progreso del curso" />
    </div>
  );
}

/* ───────────── encabezado de la clase (debajo del video, como en Platzi) ───────────── */

function LessonHead({ outline }: { outline: OutlineView }) {
  const { lesson, done, setDone } = useLessonCtx();
  const regHref = useRegHref();
  return (
    <section className="lh" aria-label="Clase">
      <div className="lh-copy">
        <p className="lh-over">
          <span className="lh-course clamp1">{lesson.kind === 'practice' ? 'Práctica guiada' : outline.title}</span>
          <span className="tnum">
            {lesson.kind === 'practice' ? '' : `Clase ${lesson.index + 1} de ${lesson.total} · `}
            {fmt(lesson.durationS)}
          </span>
          {done && (
            <span className="lh-done">
              <Icon name="check_circle" size={16} fill /> Completada
            </span>
          )}
        </p>
        <h1 className="lh-title">{lesson.title}</h1>
      </div>
      <div className="lh-actions">
        {lesson.kind === 'practice' ? (
          <a className={btn('primary', 'md', 'cta-glow')} href={regHref} onClick={trackReg}>
            Reservar mi lugar <Icon name="arrow_forward" />
          </a>
        ) : (
          <>
            {lesson.prev && (
              <LessonLink href={`${lesson.basePath}/${lesson.prev.slug}`} className={btn('tertiary', 'md', 'lh-nav')} aria-label={`Anterior: ${lesson.prev.title}`}>
                <Icon name="arrow_back" /> <span className="hide-sm">Anterior</span>
              </LessonLink>
            )}
            {!lesson.locked && (
              <button type="button" className={btn(done ? 'tonal' : 'tertiary', 'md', 'lh-done-btn')} onClick={() => setDone(!done)} aria-pressed={done}>
                <Icon name="check_circle" fill={done} /> <span>{done ? 'Completada' : 'Marcar completada'}</span>
              </button>
            )}
            {lesson.next && (
              <LessonLink href={`${lesson.basePath}/${lesson.next.slug}`} className={btn('primary', 'md', 'lh-nav')} aria-label={`Siguiente: ${lesson.next.title}`}>
                <span className="hide-sm">Siguiente</span> <Icon name="arrow_forward" />
              </LessonLink>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** true en escritorio (temario en la columna derecha); en móvil el temario es una pestaña más */
function useDesktop() {
  const [d, setD] = useState(false);
  useEffect(() => {
    const mq = matchMedia('(min-width: 1024px)');
    const on = () => setD(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return d;
}

/* ───────────── Fuegos: siguiente paso hacia FAM 2027 (enlace intacto) ───────────── */

function FamCard() {
  const regHref = useRegHref();
  const [left, setLeft] = useState('');
  useEffect(() => setLeft(daysLeft()), []);
  return (
    <div className="fam-cta">
      <p className="fam-over">
        <span className="live-dot" aria-hidden="true" /> Siguiente paso · En vivo
      </p>
      <h3 className="t-card" style={{ marginTop: 4 }}>
        {EVENT.title}
      </h3>
      <p className="t-body-m c-variant" style={{ marginTop: 4 }}>
        Martes 1 de diciembre de 2026 · 7:00 p. m. hora Colombia · En vivo por Zoom
      </p>
      {left && (
        <p className="t-label-l c-primary tnum" style={{ marginTop: 8 }}>
          {left}
        </p>
      )}
      <a className={btn('primary', 'lg', 'wide')} href={regHref} onClick={trackReg} style={{ marginTop: 12 }}>
        Reservar mi lugar
      </a>
      <button className={btn('plain', 'md', 'wide')} type="button" onClick={ics} style={{ marginTop: 4 }}>
        <Icon name="calendar_month" /> Agregar a mi calendario
      </button>
    </div>
  );
}

function MobileFamBar() {
  const { playing } = useLessonCtx();
  const regHref = useRegHref();
  const [left, setLeft] = useState('');
  useEffect(() => setLeft(daysLeft()), []);
  return (
    <div className="mcta" data-off={playing}>
      <span className="stack" style={{ flex: 1, minWidth: 0 }}>
        <b className="t-label-l">Mar 1 dic · En vivo</b>
        <span className="t-label-s c-variant">{left}</span>
      </span>
      <a className={btn('primary', 'md', 'cta-glow')} href={regHref} onClick={trackReg}>
        Reservar mi lugar
      </a>
    </div>
  );
}

/* ───────────── página del reproductor ───────────── */

/** kiosk: enlace público de Fuegos. Sin navegación hacia el resto de la plataforma (sin menú, buscador, volver, comentarios ni login). */
export function PlayerPage({ outline, progress, user, kiosk = false }: { outline: OutlineView; progress: Prog; user: PlayerUser; kiosk?: boolean }) {
  const { lesson } = useLessonCtx();
  const shell = useShell();
  const router = useRouter();
  const go = useLessonNav();
  const desktop = useDesktop();
  const [tab, setTab] = useState(lesson.kind === 'practice' ? 'recursos' : 'clases');
  // en escritorio el temario vive en la columna derecha: la pestaña por defecto bajo el video es Comentarios
  useEffect(() => {
    if (desktop && tab === 'clases') setTab(kiosk ? 'recursos' : 'comentarios');
  }, [desktop, tab, kiosk]);
  const [ask, setAsk] = useState(false);
  const [remind, setRemind] = useState(false);
  const presence = useLive((s) => s.presence);
  const unread = useUnread(shell?.data.unread ?? 0);
  useLiveChannels({ practice: lesson.isFree ? lesson.id : undefined });

  useEffect(() => {
    if (lesson.next) router.prefetch(`${lesson.basePath}/${lesson.next.slug}`);
  }, [lesson, router]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('ask') === '1') setAsk(true);
  }, []);
  // después de la primera práctica guardada: elegir hora de recordatorio (se pregunta una vez)
  useEffect(() => {
    if (!user || user.reminderHour !== null) return;
    const on = (e: Event) => {
      const d = (e as CustomEvent<Delta>).detail;
      let asked = false;
      try {
        asked = !!localStorage.getItem('irb-reminder-asked');
        localStorage.setItem('irb-reminder-asked', '1');
      } catch {}
      if (!asked && d.daysPracticed >= 1) setRemind(true);
    };
    window.addEventListener('irb:practice-closed', on);
    return () => window.removeEventListener('irb:practice-closed', on);
  }, [user]);

  const back = lesson.kind === 'practice' ? '/' : `/cursos/${lesson.courseSlug}`;

  return (
    <div className="player-page">
      <header className="pp-info">
        {kiosk ? (
          <span style={{ padding: '0 8px', display: 'grid' }}>
            <Isotype size={28} />
          </span>
        ) : (
          <Link href={back} className="icon-btn" aria-label={lesson.kind === 'practice' ? 'Ir al inicio' : `Volver a ${outline.title}`}>
            <Icon name="arrow_back" />
          </Link>
        )}
        <span className="stack" style={{ minWidth: 0, flex: 1 }}>
          <span className="t-label-l clamp1">{lesson.kind === 'practice' ? 'Práctica guiada' : outline.title}</span>
          {presence !== null && presence > 1 && (
            <span className="t-label-s c-variant" aria-live="polite">
              {presence} personas practicando ahora
            </span>
          )}
        </span>
        {shell && (
          <button type="button" className="icon-btn" onClick={shell.openSearch} aria-label="Buscar">
            <Icon name="search" />
          </button>
        )}
        {shell?.data.user && (
          <>
            <ThemeToggle />
            {shell.data.streak && <StreakPill streak={shell.data.streak} />}
            <button type="button" className="icon-btn" onClick={shell.openNotifs} aria-label={unread ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}>
              <Icon name="notifications" />
              {unread > 0 && <span className="dot-badge tnum">{unread > 9 ? '9+' : unread}</span>}
            </button>
            <UserMenu name={shell.data.user.name} />
          </>
        )}
        {!kiosk && !shell?.data.user && (
          <Link href={`/entrar?next=${encodeURIComponent(`${lesson.basePath}/${lesson.slug}`)}`} className={btn('tertiary', 'sm')}>
            Entrar
          </Link>
        )}
      </header>

      <main className="pp-main">
        <VideoCard soundOn={!!user?.soundOn} onRequestNext={lesson.next ? () => go(`${lesson.basePath}/${lesson.next!.slug}`) : undefined} />
      </main>

      <div className="pp-head">
        <LessonHead outline={outline} />
      </div>

      <section className="pp-tabs" aria-label="Comentarios y recursos de la clase">
        <div className="rpanel" id="rpanel">
          <AnimatePresence>{ask && !desktop && <AskPanel onClose={() => setAsk(false)} />}</AnimatePresence>
          <Tabs.Root value={tab} onValueChange={setTab} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
            <Tabs.List className="rtabs" aria-label="Panel de la clase">
              {!desktop && (
                <Tabs.Trigger value="clases" className="rtab">
                  Clases
                  {tab === 'clases' && <m.span layoutId="rtab-ind" className="rtab-ind" transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} />}
                </Tabs.Trigger>
              )}
              {!kiosk && (
                <Tabs.Trigger value="comentarios" className="rtab">
                  <Icon name="forum" size={18} /> Comentarios
                  {tab === 'comentarios' && <m.span layoutId="rtab-ind" className="rtab-ind" transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} />}
                </Tabs.Trigger>
              )}
              <Tabs.Trigger value="recursos" className="rtab">
                <Icon name="folder_open" size={18} /> Recursos
                {tab === 'recursos' && <m.span layoutId="rtab-ind" className="rtab-ind" transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} />}
              </Tabs.Trigger>
            </Tabs.List>
            {!desktop && (
              <Tabs.Content value="clases" className="rscroll">
                <div style={{ padding: '4px 4px 12px' }}>
                  <CourseProgressHead outline={outline} progress={progress} />
                </div>
                <ClassList outline={outline} progress={progress} />
                {lesson.kind === 'practice' && <FamCard />}
              </Tabs.Content>
            )}
            {!kiosk && (
              <Tabs.Content value="comentarios" className="rscroll">
                <Comments lessonId={lesson.id} me={user?.name ?? null} locked={lesson.locked} />
              </Tabs.Content>
            )}
            <Tabs.Content value="recursos" className="rscroll">
              <Resources outline={outline} />
              {lesson.kind === 'practice' && <FamCard />}
            </Tabs.Content>
          </Tabs.Root>
          {!lesson.locked && !desktop && <AskDock onOpen={() => setAsk(true)} />}
        </div>
      </section>

      {desktop && (
        <aside className="pp-side" aria-label="Contenido del curso">
          <div className="side-card">
            <AnimatePresence>{ask && <AskPanel onClose={() => setAsk(false)} />}</AnimatePresence>
            <div className="side-head">
              <span className="side-cover" aria-hidden="true">
                <CoverArt title={outline.title} small />
                {outline.cover && <Image src={outline.cover} alt="" fill sizes="56px" />}
              </span>
              <span className="stack" style={{ minWidth: 0 }}>
                <span className="t-overline c-variant">{lesson.kind === 'practice' ? 'Práctica' : 'Contenido del curso'}</span>
                <b className="side-title clamp2">{lesson.kind === 'practice' ? 'Práctica guiada' : outline.title}</b>
              </span>
            </div>
            <div className="side-progress">
              <CourseProgressHead outline={outline} progress={progress} />
            </div>
            <div className="rscroll side-list">
              <ClassList outline={outline} progress={progress} />
              {lesson.kind === 'practice' && <FamCard />}
            </div>
            {!lesson.locked && <AskDock onOpen={() => setAsk(true)} />}
          </div>
        </aside>
      )}

      {lesson.kind === 'practice' && <MobileFamBar />}
      {user && <ReminderSheet open={remind} onOpenChange={setRemind} />}
    </div>
  );
}
