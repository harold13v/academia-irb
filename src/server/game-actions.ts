'use server';

import { getGameMini, type GameMini } from './game';
import { currentUser } from './session';

/** Chip de nivel y misiones: se vuelve a pedir con cada delta del worker. */
export async function gameMini(): Promise<GameMini | null> {
  const u = await currentUser();
  return u ? getGameMini(`u:${u.id}`, u.dailyGoalMin, u.timezone) : null;
}
