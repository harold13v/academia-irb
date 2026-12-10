import { NextResponse, type NextRequest } from 'next/server';

/**
 * - Pasa la ruta al layout del curso (x-pathname) para que renderice en el servidor la clase actual.
 * - Borra la marca del antiguo enlace de regalo /fuegos (irb_kiosk) a quien todavía la tenga.
 */
export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set('x-pathname', req.nextUrl.pathname);
  const res = NextResponse.next({ request: { headers } });
  if (req.cookies.get('irb_kiosk')) res.cookies.delete('irb_kiosk');
  return res;
}

export const config = { matcher: ['/((?!_next/|api/|icons/|sw.js|manifest.webmanifest|favicon).*)'] };
