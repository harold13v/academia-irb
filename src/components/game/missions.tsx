'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import type { MissionState } from '@/lib/missions-db';
import type { GameMini } from '@/server/game';
import { gameMini } from '@/server/game-actions';
import { Icon } from '../sin/ui';
import { celebrate } from './celebrate';

/** Estado compartido del chip de nivel y las misiones; se refresca con cada delta del worker (SSE). */
export function useGameMini(initial: GameMini | null) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['game-mini'], queryFn: gameMini, initialData: initial, staleTime: 30_000, enabled: !!initial });
  useEffect(() => {
    const on = () => void qc.invalidateQueries({ queryKey: ['game-mini'] });
    window.addEventListener('irb:delta', on);
    return () => window.removeEventListener('irb:delta', on);
  }, [qc]);
  return q.data ?? initial;
}

export function MissionList({ missions, compact }: { missions: MissionState[]; compact?: boolean }) {
  return (
    <ol className={`missions${compact ? ' compact' : ''}`}>
      {missions.map((m, i) => (
        <li key={m.key} data-done={m.done} style={{ ['--i' as string]: i }}>
          <span className="mi-check" aria-hidden="true">
            {m.done ? <Icon name="check" /> : <Icon name={m.icon} />}
          </span>
          <span className="mi-txt">
            <b>{m.title}</b>
            {!compact && <span>{m.done ? 'Cumplida' : m.hint}</span>}
          </span>
          <span className="sr-only">{m.done ? 'cumplida' : 'pendiente'}</span>
        </li>
      ))}
    </ol>
  );
}

/** Tarjeta "Misiones de hoy": tres pasos pequeños, un bono al cumplirlas. Sin cuenta regresiva, sin azar. */
export function MissionsCard({ initial }: { initial: GameMini }) {
  const g = useGameMini(initial)!;
  const all = g.missionsDone >= g.missionsTotal;
  const prev = useRef(all);
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (all && !prev.current && card.current) {
      const r = card.current.getBoundingClientRect();
      celebrate({ x: r.left + r.width / 2, y: r.top + 40 });
    }
    prev.current = all;
  }, [all]);
  return (
    <div ref={card} className="card mcard" data-all={all}>
      <div className="mcard-h">
        <div className="stack" style={{ gap: 4 }}>
          <span className="t-overline c-variant">Misiones de hoy</span>
          <b className="mcard-title">{all ? 'Día completo' : g.missionsDone === 0 ? 'Tres pasos para hoy' : `Vas ${g.missionsDone} de ${g.missionsTotal}`}</b>
        </div>
        <span className="mcard-count tnum" aria-label={`${g.missionsDone} de ${g.missionsTotal} misiones`}>
          {Array.from({ length: g.missionsTotal }, (_, i) => (
            <span key={i} data-on={i < g.missionsDone} />
          ))}
        </span>
      </div>
      <MissionList missions={g.missions} />
      <div className="mcard-foot">
        <span className="xp-pill" data-on={g.bonus}>
          <Icon name={g.bonus ? 'check_circle' : 'bolt'} fill /> {g.bonus ? `+${g.bonusXp} XP ganados` : `+${g.bonusXp} XP al completar las tres`}
        </span>
        <Link href="/camino" className="mcard-link">
          Tu camino <Icon name="arrow_forward" />
        </Link>
      </div>
    </div>
  );
}
