/** Estado de las misiones de un día (servidor y worker). Sin 'server-only': el worker lo importa fuera de Next. */
import { missionsFor, type MissionDef } from './missions';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Q = (strings: TemplateStringsArray, ...values: any[]) => Promise<any[]>;

export type MissionState = MissionDef & { done: boolean };

export async function missionStatus(sql: Q, subject: string, day: string, tz: string): Promise<{ list: MissionState[]; all: boolean; bonus: boolean }> {
  const list = missionsFor(day);
  const [r] = await sql`
    select
      coalesce((select goal_met from practice_days where subject = ${subject} and day = ${day}::date), false) goal,
      exists (select 1 from xp_ledger where subject = ${subject} and source in ('lesson_complete', 'reading_complete') and (ts at time zone ${tz})::date = ${day}::date) lesson,
      exists (select 1 from events where subject = ${subject} and name = 'note.created' and (ts at time zone ${tz})::date = ${day}::date) note,
      exists (select 1 from events where subject = ${subject} and name = 'comment.created' and (ts at time zone ${tz})::date = ${day}::date) comment,
      exists (select 1 from xp_ledger where idempotency_key = ${`${subject}:day:${day}`}) bonus`;
  const done = (k: string) => Boolean((r as Record<string, unknown>)?.[k]);
  const states = list.map((m) => ({ ...m, done: done(m.key) }));
  return { list: states, all: states.every((m) => m.done), bonus: done('bonus') };
}
