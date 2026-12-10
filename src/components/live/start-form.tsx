'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { startLive } from '@/server/live-actions';
import { Icon } from '../sin/ui';

/** Abrir una transmisión (solo administración): con la cámara del navegador o con un enlace de YouTube / Vimeo. */
export function StartLiveForm() {
  const router = useRouter();
  const [mode, setMode] = useState<'camera' | 'embed'>('camera');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submit = (fd: FormData) =>
    start(async () => {
      setError(null);
      const r = await startLive({ title: String(fd.get('title') ?? ''), description: String(fd.get('description') ?? ''), mode, embedUrl: String(fd.get('embedUrl') ?? '') });
      if (!r.ok) return setError(r.error);
      router.push(`/en-vivo/${r.data!.id}`);
    });
  return (
    <form action={submit} className="card live-start">
      <div className="stack" style={{ gap: 4 }}>
        <span className="t-overline c-variant">Solo administración</span>
        <b className="live-start-title">Abrir una clase en vivo</b>
      </div>
      <label className="lf">
        <span>Título</span>
        <input name="title" required maxLength={120} placeholder="Meditación de luz en vivo" />
      </label>
      <label className="lf">
        <span>Descripción (opcional)</span>
        <input name="description" maxLength={500} placeholder="Práctica guiada y preguntas abiertas" />
      </label>
      <div className="lf">
        <span>Cómo vas a transmitir</span>
        <div className="live-modes" role="radiogroup">
          <button type="button" role="radio" aria-checked={mode === 'camera'} onClick={() => setMode('camera')}>
            <Icon name="videocam" fill />
            <b>Mi cámara</b>
            <small>Desde este navegador, con chat. Ideal hasta ~25 personas.</small>
          </button>
          <button type="button" role="radio" aria-checked={mode === 'embed'} onClick={() => setMode('embed')}>
            <Icon name="smart_display" fill />
            <b>Enlace de YouTube o Vimeo</b>
            <small>Para audiencias grandes. El chat es el de la Academia.</small>
          </button>
        </div>
      </div>
      {mode === 'embed' && (
        <label className="lf">
          <span>Enlace de la transmisión</span>
          <input name="embedUrl" type="url" required placeholder="https://www.youtube.com/watch?v=… o https://vimeo.com/event/…" />
        </label>
      )}
      {error && (
        <p className="auth-error" role="alert">
          <Icon name="error" fill /> {error}
        </p>
      )}
      <button className="btn primary lg" type="submit" disabled={pending}>
        {pending ? 'Abriendo la sala…' : (
          <>
            <span className="live-dot" /> Empezar transmisión
          </>
        )}
      </button>
      <p className="t-label-m c-variant">Al empezar, todas las alumnas reciben un aviso en la campana.</p>
    </form>
  );
}

/** En la portada de En vivo, sin transmisión abierta: revisa cada 20 s si empezó una. */
export function LiveWatcher() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
