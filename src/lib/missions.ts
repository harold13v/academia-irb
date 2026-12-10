/**
 * Misiones del día: tres, iguales para todas ese día, deterministas (nada al azar, nada que "tirar").
 * Las dos primeras son siempre las mismas (la práctica y una clase); la tercera rota entre escribir y compartir.
 * Cumplir las tres da el bono "Día completo" una sola vez por día. Lo usan el motor (worker) y la interfaz.
 */
export type MissionKey = 'goal' | 'lesson' | 'note' | 'comment';
export type MissionDef = { key: MissionKey; title: string; hint: string; icon: string; href?: string };

export const MISSIONS: Record<MissionKey, MissionDef> = {
  goal: { key: 'goal', title: 'Cumple tu meta de práctica', hint: 'Los minutos que elegiste para hoy', icon: 'self_improvement' },
  lesson: { key: 'lesson', title: 'Completa una clase', hint: 'Cualquier clase de tus cursos', icon: 'play_circle' },
  note: { key: 'note', title: 'Escribe una nota', hint: 'Lo que surgió durante la práctica', icon: 'edit_note' },
  comment: { key: 'comment', title: 'Comparte un aporte o una pregunta', hint: 'En los comentarios de una clase', icon: 'forum' },
};

/** Día YYYY-MM-DD → número de día (estable entre zonas: se usa la fecha local ya calculada). */
const dayNum = (day: string) => Math.floor(Date.parse(day + 'T12:00:00Z') / 86_400_000);

export function missionsFor(day: string): MissionDef[] {
  return [MISSIONS.goal, MISSIONS.lesson, dayNum(day) % 2 === 0 ? MISSIONS.note : MISSIONS.comment];
}

/** XP del bono por completar las tres (lo lee el motor desde gamification_rules; este es el valor por defecto del seed). */
export const DAY_COMPLETE_XP = 20;
