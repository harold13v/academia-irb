'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { signIn, type SignInState } from '@/server/actions';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn primary lg wide auth-submit" type="submit" disabled={pending} aria-busy={pending} data-magnetic>
      {pending ? (
        <>
          <span className="auth-spin" aria-hidden="true" /> Entrando…
        </>
      ) : (
        <>
          Entrar a mi práctica <span aria-hidden="true">→</span>
        </>
      )}
    </button>
  );
}

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState<SignInState, FormData>(signIn, null);
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [shake, setShake] = useState(0);
  const pw = useRef<HTMLInputElement>(null);
  const email = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!state?.error) return;
    setShake((n) => n + 1);
    (state.field === 'email' ? email : pw).current?.focus();
    if (state.field === 'password') pw.current?.select();
  }, [state]);

  const onKey = (e: React.KeyboardEvent) => setCaps(e.getModifierState?.('CapsLock') ?? false);

  return (
    <form action={action} className="auth-form" key={shake} data-shake={shake > 0 && !!state?.error} noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="auth-field" data-invalid={state?.field === 'email'}>
        <label htmlFor="email">Correo electrónico</label>
        <div className="auth-input">
          <span className="ms" aria-hidden="true">
            alternate_email
          </span>
          <input
            ref={email}
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            placeholder="tu@correo.com"
            defaultValue={state?.email ?? ''}
            autoFocus={!state}
            aria-invalid={state?.field === 'email'}
            aria-describedby={state?.error ? 'auth-error' : undefined}
          />
        </div>
      </div>

      <div className="auth-field" data-invalid={state?.field === 'password'}>
        <div className="auth-label-row">
          <label htmlFor="password">Contraseña</label>
          <Link href="/ayuda#acceso" className="auth-link">
            ¿La olvidaste?
          </Link>
        </div>
        <div className="auth-input">
          <span className="ms" aria-hidden="true">
            key
          </span>
          <input
            ref={pw}
            id="password"
            name="password"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            required
            placeholder="••••••••••"
            onKeyDown={onKey}
            onKeyUp={onKey}
            autoFocus={!!state?.email}
            aria-invalid={state?.field === 'password'}
            aria-describedby={state?.error ? 'auth-error' : caps ? 'auth-caps' : undefined}
          />
          <button type="button" className="auth-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={show}>
            <span className="ms">{show ? 'visibility_off' : 'visibility'}</span>
          </button>
        </div>
        {caps && (
          <p id="auth-caps" className="auth-hint">
            <span className="ms" aria-hidden="true">
              keyboard_capslock
            </span>
            Bloq Mayús está activado
          </p>
        )}
      </div>

      {state?.error && (
        <p id="auth-error" className="auth-error" role="alert">
          <span className="ms fill" aria-hidden="true">
            error
          </span>
          {state.error}
        </p>
      )}

      <label className="auth-remember">
        <input type="checkbox" name="remember" defaultChecked />
        <span className="auth-check" aria-hidden="true">
          <span className="ms">check</span>
        </span>
        Mantener mi sesión abierta en este dispositivo
      </label>

      <Submit />
    </form>
  );
}
