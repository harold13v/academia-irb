'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

/* ───────────── navegación entre clases con View Transitions (mejora progresiva) ───────────── */

export function useLessonNav() {
  const router = useRouter();
  return (href: string) => {
    const doc = document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => unknown };
    if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return router.push(href, { scroll: false });
    doc.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          router.push(href, { scroll: false });
          const t0 = location.pathname;
          const check = () => (location.pathname !== t0 ? resolve() : requestAnimationFrame(check));
          requestAnimationFrame(check);
          setTimeout(resolve, 600);
        }),
    );
  };
}

export function LessonLink({ href, className, children, onClick, ...rest }: { href: string; className?: string; children: React.ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const go = useLessonNav();
  return (
    <Link
      {...rest}
      href={href}
      scroll={false}
      className={className}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        go(href);
      }}
    >
      {children}
    </Link>
  );
}
