'use client';

import * as Popover from '@radix-ui/react-popover';
import Link from 'next/link';
import type { GameMini } from '@/server/game';
import { Icon } from '../sin/ui';
import { LevelRing } from './level-ring';
import { MissionList, useGameMini } from './missions';

/** Chip de la barra superior: etapa actual + anillo de XP; abre un resumen con las misiones del día. */
export function LevelChip({ initial }: { initial: GameMini }) {
  const g = useGameMini(initial)!;
  const span = g.next !== null ? g.next - g.floor : 0;
  const pct = g.next !== null ? (g.xp - g.floor) / Math.max(1, span) : 1;
  return (
    <Popover.Root>
      <Popover.Trigger className="level-chip" aria-label={`Etapa ${g.level}: ${g.levelName}. ${g.missionsDone} de ${g.missionsTotal} misiones hoy`}>
        <LevelRing value={pct} size={30} stroke={2.5}>
          <span className="tnum">{g.level}</span>
        </LevelRing>
        <span className="level-chip-txt">
          <b>{g.levelName}</b>
          <span className="tnum">
            {g.missionsDone}/{g.missionsTotal} hoy
          </span>
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="popover level-pop" align="end" sideOffset={10}>
          <div className="lp-head">
            <LevelRing value={pct} size={64} stroke={4}>
              <span className="lp-n tnum">{g.level}</span>
            </LevelRing>
            <div className="stack" style={{ gap: 2, minWidth: 0 }}>
              <span className="t-overline c-variant">Etapa {g.level}</span>
              <b className="lp-name">{g.levelName}</b>
              <span className="t-label-m c-variant tnum">{g.next !== null ? `${g.next - g.xp} XP para la siguiente etapa` : 'Etapa final del camino'}</span>
            </div>
          </div>
          <div className="lp-bar" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.max(0.02, pct)})` }} />
          </div>
          <p className="t-overline c-variant" style={{ margin: '16px 0 8px' }}>
            Misiones de hoy · {g.missionsDone}/{g.missionsTotal}
          </p>
          <MissionList missions={g.missions} compact />
          <Link href="/camino" className="btn primary wide" style={{ marginTop: 16 }}>
            Ver mi camino <Icon name="arrow_forward" />
          </Link>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
