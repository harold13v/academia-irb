/** Tema de la interfaz: día (por defecto) o noche. Vive en una cookie para pintar el tema correcto desde el servidor, sin parpadeo. */
export type Theme = 'light' | 'dark';
export const THEME_COOKIE = 'irb_theme';
export const DEFAULT_THEME: Theme = 'light';
export const asTheme = (v: string | null | undefined): Theme => (v === 'dark' || v === 'light' ? v : DEFAULT_THEME);
/** valor de <html data-theme>: los roles de color de rayo.css y day.css cuelgan de aquí */
export const dataTheme = (t: Theme) => (t === 'dark' ? 'irb-dark' : 'irb-light');
export const THEME_COLOR: Record<Theme, string> = { light: '#fbf8f2', dark: '#05041a' };
