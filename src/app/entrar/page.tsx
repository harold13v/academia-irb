import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { ThemeToggle } from '@/components/theme-toggle';
import { Isotype } from '@/components/sin/ui';
import { currentUser } from '@/server/session';

export const metadata: Metadata = { title: 'Entrar' };

/**
 * Ingreso: a la izquierda la "obra" (noche índigo, Ximena, órbitas y el haz del espectro) en ambos temas;
 * a la derecha el formulario sobre el lienzo del tema elegido. En móvil la obra queda como banda superior.
 */
export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next?.startsWith('/') && !next.startsWith('//') ? next : '/';
  // con currentUser (no solo el JWT): una cookie de una cuenta borrada no debe crear un bucle de redirecciones
  if (await currentUser()) redirect(safeNext);
  return (
    <main className="auth">
      <section className="auth-art" aria-hidden="true">
        <div className="auth-art-in">
          <span className="auth-beam" />
          <span className="auth-orbit o1" />
          <span className="auth-orbit o2" />
          <span className="auth-orbit o3" />
          <div className="auth-portrait">
            <Image src="/brand/ximena.webp" alt="" fill priority sizes="(min-width: 1100px) 560px, 80vw" />
          </div>
          <div className="auth-quote">
            <p className="auth-over">Academia IRB® · Indigo Ray Balancing</p>
            <p className="auth-line">
              Tu práctica <em>empieza aquí.</em>
            </p>
            <p className="auth-cap">Cursos, programas y prácticas guiadas con Ximena Duque Valencia. Retoma donde quedaste, a tu ritmo, desde cualquier pantalla.</p>
            <ul className="auth-stats">
              <li>
                <b>200 mil+</b> personas
              </li>
              <li>
                <b>18</b> países
              </li>
              <li>
                <b>20</b> años
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="auth-panel">
        <header className="auth-top">
          <Link href="/" className="auth-brand" aria-label="Academia IRB® · inicio">
            <Isotype size={34} />
            <span>
              <b>IRB®</b> Academia
            </span>
          </Link>
          <ThemeToggle variant="pill" />
        </header>

        <div className="auth-card">
          <p className="auth-eyebrow">
            <span className="auth-dot" /> Bienvenida de vuelta
          </p>
          <h1 className="auth-title">
            Entra a tu <em>práctica</em>
          </h1>
          <p className="auth-sub">Usa el correo y la contraseña de tu cuenta de la Academia.</p>
          <LoginForm next={safeNext} />
          <div className="auth-or">
            <span>o</span>
          </div>
          <Link href="/practicas/fuegos" className="auth-free">
            <span className="auth-free-ico" aria-hidden="true">
              <span className="ms fill">self_improvement</span>
            </span>
            <span className="auth-free-txt">
              <b>Prueba la práctica gratuita</b>
              <span>Fuegos · 27 minutos, sin cuenta</span>
            </span>
            <span className="ms" aria-hidden="true">
              arrow_forward
            </span>
          </Link>
        </div>

        <footer className="auth-foot">
          <span className="ms" aria-hidden="true">
            lock
          </span>
          Conexión cifrada · ¿No puedes entrar? <Link href="/ayuda">Escríbenos</Link>
        </footer>
      </section>
    </main>
  );
}
