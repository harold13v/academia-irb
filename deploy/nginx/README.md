# nginx de staging (copia de referencia)

Copia de lo que corre en el servidor, en
`/etc/nginx/conf.d/users/irbximena/staging-academia.irbximena.com/`
(ea-nginx incluye ese directorio dentro del `server` de staging-academia.irbximena.com).

- `academia-proxy.conf`: rutas del sitio.
  - `/api/stream` y `/api/live/<id>/stream` (SSE): sin buffering y con timeouts de 24 h. El stream manda un ping cada 20 s.
  - `/_next/static/`: se sirve directo del disco (alias a `academia-current`), con caché de 1 año y gzip.
  - Todo lo demás va por proxy a Next.js en 127.0.0.1:4200.
- `academia-proxy.inc`: headers comunes del proxy.

nginx no define `Permissions-Policy`: el header que llega es el de la app (`camera=(self), microphone=(self), display-capture=(self)`), y lo necesita el admin para transmitir en /en-vivo.

Si se cambia algo aquí, hay que copiarlo al servidor y correr `nginx -t && systemctl reload nginx`. El repo no se despliega solo a nginx.
