import { redirect } from 'next/navigation';

/** El enlace de regalo de Fuegos terminó: los enlaces viejos van al inicio. */
export default function FuegosRegaloTerminado() {
  redirect('/');
}
