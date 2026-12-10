import 'server-only';
import { sql } from '@/db';
import { missionStatus, type MissionState } from '@/lib/missions-db';
import { getStats, type Stats } from './data';

/**
 * Lo que la interfaz necesita para "Tu camino": nivel, misiones de hoy, XP de la semana, logros con su avance
 * y las reglas a la vista (transparencia: se sabe siempre por qué y cuánto se gana; nada es al azar).
 */
export type AchievementView = { key: string; title: string; description: string; xp: number; earnedAt: Date | null; current: number; goal: number; type: string };
export type DayXp = { day: string; label: string; xp: number; today: boolean };
export type Rule = { key: string; label: string; amount: number };
export type Game = {
  stats: Stats;
  missions: MissionState[];
  missionsDone: number;
  dayBonus: boolean;
  dayBonusXp: number;
  week: DayXp[];
  weekXp: number;
  achievements: AchievementView[];
  rules: Rule[];
  levels: { level: number; name: string; threshold: number; unlockLabel: string | null }[];
};

const todayIn = (tz: string) => new Date().toLocaleDateString('en-CA', { timeZone: tz });

export async function getMissions(subject: string, tz: string) {
  const day = todayIn(tz);
  const [ms, [rule]] = await Promise.all([missionStatus(sql as never, subject, day, tz), sql<{ amount: number }[]>`select amount from gamification_rules where key = 'day_complete' and enabled`]);
  return { list: ms.list, done: ms.list.filter((m) => m.done).length, bonus: ms.bonus, bonusXp: rule?.amount ?? 0 };
}

/** Lo mínimo para la barra superior (chip de nivel). */
export async function getGameMini(subject: string, goalMin: number, tz: string) {
  const [stats, ms] = await Promise.all([getStats(subject, goalMin, tz), getMissions(subject, tz)]);
  return { level: stats.level, levelName: stats.levelName, xp: stats.xp, floor: stats.levelFloor, next: stats.nextThreshold, missionsDone: ms.done, missionsTotal: ms.list.length, missions: ms.list, bonus: ms.bonus, bonusXp: ms.bonusXp };
}
export type GameMini = Awaited<ReturnType<typeof getGameMini>>;

export async function getGame(subject: string, goalMin: number, tz: string): Promise<Game> {
  const today = todayIn(tz);
  const [stats, ms, weekRows, ach, metricsRow, best, rules, levels] = await Promise.all([
    getStats(subject, goalMin, tz),
    getMissions(subject, tz),
    sql<{ day: string; xp: number }[]>`
      select to_char((ts at time zone ${tz})::date, 'YYYY-MM-DD') as day, sum(amount)::int xp from xp_ledger
      where subject = ${subject} and ts > now() - interval '8 days' group by 1`,
    sql<{ key: string; title: string; description: string; xp: number; rule: { type: string; gte: number }; earnedAt: Date | null }[]>`
      select a.key, a.title, a.description, a.xp, a.rule, u.earned_at "earnedAt" from achievements a
      left join user_achievements u on u.key = a.key and u.subject = ${subject} order by u.earned_at is null, a.position`,
    sql<Record<string, number>[]>`
      select (select count(*) from practice_days where subject = ${subject})::int days_practiced,
             (select count(*) from xp_ledger where subject = ${subject} and source in ('lesson_complete','reading_complete'))::int lessons_completed,
             (select count(*) from xp_ledger where subject = ${subject} and source = 'note')::int notes,
             (select count(*) from xp_ledger where subject = ${subject} and source = 'course_complete')::int course_completed,
             (select count(*) from practice_days where subject = ${subject} and goal_met)::int goal_days,
             (select count(*) from events where subject = ${subject} and name = 'comment.created')::int comments,
             (select count(*) from xp_ledger where subject = ${subject} and source = 'live_attend')::int live_sessions,
             (select count(*) from xp_ledger where subject = ${subject} and source = 'day_complete')::int day_complete`,
    sql<{ best_run: number }[]>`select best_run from subject_stats where subject = ${subject}`,
    sql<Rule[]>`select key, label, amount from gamification_rules where enabled order by amount desc`,
    sql<{ level: number; name: string; threshold: number; unlockLabel: string | null }[]>`select level, name, threshold, unlock_label "unlockLabel" from levels order by level`,
  ]);
  const metrics: Record<string, number> = { ...(metricsRow[0] ?? {}), run_days: best[0]?.best_run ?? 0 };
  const byDay = new Map(weekRows.map((r) => [r.day, r.xp]));
  const labels = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
  const week: DayXp[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() - (6 - i));
    const day = d.toISOString().slice(0, 10);
    return { day, label: labels[d.getUTCDay()]!, xp: byDay.get(day) ?? 0, today: i === 6 };
  });
  return {
    stats,
    missions: ms.list,
    missionsDone: ms.done,
    dayBonus: ms.bonus,
    dayBonusXp: ms.bonusXp,
    week,
    weekXp: week.reduce((a, d) => a + d.xp, 0),
    achievements: ach.map((a) => ({ key: a.key, title: a.title, description: a.description, xp: a.xp, earnedAt: a.earnedAt, type: a.rule.type, goal: a.rule.gte, current: Math.min(a.rule.gte, metrics[a.rule.type] ?? 0) })),
    rules,
    levels,
  };
}
