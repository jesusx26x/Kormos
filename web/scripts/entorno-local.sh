#!/usr/bin/env bash
# Deja el sitio compilado y abierto en http://localhost:3100 con contenido de
# muestra, sobre una base PostgreSQL propia de esta máquina.
#
#   npm run entorno              (reutiliza la base si ya existe)
#   npm run entorno -- --nuevo   (borra la base local y empieza de cero)
#   npm run entorno -- --cerrar  (cierra el servidor que abrió)
set -euo pipefail
cd "$(dirname "$0")/.."

port=${PUERTO:-3100}
server=${SERVIDOR_LOCAL:-postgres://finanzas:finanzas@127.0.0.1:5432}
name=kormos_local
pidfile=.next/entorno.pid

close() {
  [ -f "$pidfile" ] && kill "$(cat "$pidfile")" 2>/dev/null || true
  rm -f "$pidfile"
}
close
[ "${1:-}" = "--cerrar" ] && exit 0

export DATABASE_URI="$server/$name" NEXT_PUBLIC_SITE_URL="http://localhost:$port"
export PAYLOAD_SECRET=${PAYLOAD_SECRET:-solo-para-esta-maquina}
# Usuario de prueba: solo existe en la base de esta máquina
export SEED_ADMIN_EMAIL=prueba@example.com SEED_ADMIN_PASSWORD=clave-de-prueba-local

[ "${1:-}" = "--nuevo" ] && psql -q "$server/postgres" -c "DROP DATABASE IF EXISTS $name WITH (FORCE)"
psql -tq "$server/postgres" -c "SELECT 1 FROM pg_database WHERE datname='$name'" | grep -q 1 || { psql -q "$server/postgres" -c "CREATE DATABASE $name"; created=1; }

# Una base recién creada que se queda a medias se borra: si no, la próxima vez parecería completa
discard() { [ -n "${created:-}" ] && psql -q "$server/postgres" -c "DROP DATABASE $name WITH (FORCE)"; exit 1; }
npm run --silent migrate || discard
npm run --silent seed || discard
npm run --silent build

if curl -s -o /dev/null "http://localhost:$port"; then
  echo "El puerto $port ya lo usa otro programa. Ciérralo o usa PUERTO=3200 npm run entorno." >&2
  exit 1
fi
nohup node node_modules/next/dist/bin/next start -p "$port" > .next/entorno.log 2>&1 &
echo $! > "$pidfile"
for _ in $(seq 60); do curl -s -o /dev/null "http://localhost:$port" && break; sleep 1; done
echo "Sitio: http://localhost:$port · Panel: http://localhost:$port/admin ($SEED_ADMIN_EMAIL / $SEED_ADMIN_PASSWORD)"
