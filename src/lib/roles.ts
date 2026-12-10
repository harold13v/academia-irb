/** Roles de la Academia. Se comparten entre servidor y cliente (solo etiquetas y permisos, nada sensible). */
export type Role = 'admin' | 'colaborador' | 'alumno';

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administración', colaborador: 'Equipo IRB', alumno: 'Alumna' };

const PERMS = {
  /** abrir, pausar y cerrar transmisiones en vivo */
  'live.host': ['admin'],
  /** fijar y ocultar mensajes del chat en vivo */
  'live.moderate': ['admin', 'colaborador'],
} as const satisfies Record<string, readonly Role[]>;

export type Perm = keyof typeof PERMS;
export const asRole = (r: string | null | undefined): Role => (r === 'admin' || r === 'colaborador' ? r : 'alumno');
export const can = (role: string | null | undefined, perm: Perm) => (PERMS[perm] as readonly Role[]).includes(asRole(role));
