'use client';

import { useEffect, useState } from 'react';
import { THEME_COLOR, THEME_COOKIE, dataTheme, type Theme } from '@/lib/theme';

const current = (): Theme => (document.documentElement.dataset.theme === 'irb-dark' ? 'dark' : 'light');

/** Cambia el tema de toda la página. Con View Transitions, el nuevo tema se abre en círculo desde el botón. */
export function setTheme(next: Theme, origin?: { x: number; y: number }) {
  const root = document.documentElement;
  const apply = () => {
    root.dataset.theme = dataTheme(next);
    root.style.colorScheme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[next]);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    window.dispatchEvent(new CustomEvent('irb:theme', { detail: next }));
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }).startViewTransition;
  if (!vt || reduce || !origin) return apply();
  root.dataset.themeSwitch = '1';
  const t = vt.call(document, apply);
  const r = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y));
  void t.ready.then(() => {
    root.animate({ clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${r}px at ${origin.x}px ${origin.y}px)`] }, { duration: 650, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-new(root)' });
    setTimeout(() => delete root.dataset.themeSwitch, 700);
  });
}

export function useTheme() {
  const [t, setT] = useState<Theme>('light');
  useEffect(() => {
    setT(current());
    const on = (e: Event) => setT((e as CustomEvent<Theme>).detail);
    window.addEventListener('irb:theme', on);
    return () => window.removeEventListener('irb:theme', on);
  }, []);
  return t;
}

/** Interruptor día/noche (barra superior). `variant="row"`: fila de ajustes con etiqueta; `variant="pill"`: selector Día · Noche. */
export function ThemeToggle({ variant = 'icon' }: { variant?: 'icon' | 'row' | 'pill' }) {
  const t = useTheme();
  const next: Theme = t === 'dark' ? 'light' : 'dark';
  const label = t === 'dark' ? 'Cambiar a modo día' : 'Cambiar a modo noche';
  const onClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTheme(next, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  };
  if (variant === 'pill')
    return (
      <div className="theme-pill" role="radiogroup" aria-label="Tema">
        {(['light', 'dark'] as const).map((v) => (
          <button key={v} type="button" role="radio" aria-checked={t === v} onClick={(e) => t !== v && onClick(e)}>
            <span className="ms fill" aria-hidden="true">{v === 'light' ? 'light_mode' : 'dark_mode'}</span>
            {v === 'light' ? 'Día' : 'Noche'}
          </button>
        ))}
      </div>
    );
  if (variant === 'row')
    return (
      <button type="button" className="theme-toggle row" onClick={onClick} aria-label={label} title={label} data-theme-now={t}>
        <span className="tt-icons" aria-hidden="true">
          <span className="ms fill tt-sun">light_mode</span>
          <span className="ms fill tt-moon">dark_mode</span>
        </span>
        <span>{t === 'dark' ? 'Modo noche' : 'Modo día'}</span>
      </button>
    );
  // interruptor día/noche: sol a la izquierda, luna a la derecha y la perilla en el tema activo (se entiende sin texto)
  return (
    <button type="button" role="switch" aria-checked={t === 'dark'} className="theme-switch" onClick={onClick} aria-label="Modo noche" title={label} data-theme-now={t}>
      <span className="ms fill ts-ico ts-sun" aria-hidden="true">
        light_mode
      </span>
      <span className="ms fill ts-ico ts-moon" aria-hidden="true">
        dark_mode
      </span>
      <span className="ts-knob" aria-hidden="true">
        <span className="ms fill">{t === 'dark' ? 'dark_mode' : 'light_mode'}</span>
      </span>
    </button>
  );
}
