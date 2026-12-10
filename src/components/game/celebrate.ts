/**
 * Celebración breve con los 8 colores del espectro IRB®: un estallido suave de destellos que caen y se apagan en ~1,6 s.
 * Sin librerías; un canvas temporal encima de todo, sin capturar el puntero. Respeta prefers-reduced-motion.
 */
import { SPECTRUM } from '../rayo/ray';

export function celebrate(opts: { x?: number; y?: number; count?: number; spread?: number } = {}) {
  if (typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.className = 'celebrate-canvas';
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  document.body.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const ox = opts.x ?? innerWidth / 2;
  const oy = opts.y ?? innerHeight * 0.42;
  const n = opts.count ?? 90;
  const spread = opts.spread ?? 1;
  type P = { x: number; y: number; vx: number; vy: number; r: number; c: string; rot: number; vr: number; shape: number; life: number };
  const ps: P[] = Array.from({ length: n }, (_, i) => {
    const a = Math.random() * Math.PI * 2;
    const v = (4 + Math.random() * 7) * spread;
    return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, r: 2 + Math.random() * 3.5, c: SPECTRUM[i % SPECTRUM.length]!, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, shape: i % 3, life: 1 };
  });
  const t0 = performance.now();
  let ring = 0;
  const frame = (now: number) => {
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    // anillo de luz que se expande desde el origen
    ring = t * 520;
    if (t < 0.6) {
      ctx.beginPath();
      ctx.arc(ox, oy, ring, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(214,178,122,${0.5 * (1 - t / 0.6)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const p of ps) {
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.22;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life = Math.max(0, 1 - t / 1.7);
      ctx.save();
      ctx.globalAlpha = p.life;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      if (p.shape === 0) {
        ctx.beginPath();
        ctx.arc(0, 0, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 1) ctx.fillRect(-p.r, -p.r / 3, p.r * 2, p.r / 1.5);
      else {
        // destello de 4 puntas
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 ? p.r * 0.35 : p.r * 1.6;
          ctx.lineTo(Math.cos((k * Math.PI) / 4) * rr, Math.sin((k * Math.PI) / 4) * rr);
        }
        ctx.fill();
      }
      ctx.restore();
    }
    if (t < 1.8) requestAnimationFrame(frame);
    else cv.remove();
  };
  requestAnimationFrame(frame);
}
