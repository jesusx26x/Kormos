#!/usr/bin/env bash
# Al abrir una sesión en la nube deja el proyecto listo: Node 24, dependencias y
# PostgreSQL. En la computadora de cada quien no hace nada.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR/web" || exit 0

if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null)" != "24" ]; then
  dir="$HOME/.cache/node24"
  if [ ! -x "$dir/bin/node" ]; then
    base=https://nodejs.org/dist/latest-v24.x
    tmp=$(mktemp -d)
    sum=$(curl -fsSL "$base/SHASUMS256.txt" | grep 'linux-x64.tar.xz$')
    file=${sum##* }
    if [ -n "$file" ] && curl -fsSL "$base/$file" -o "$tmp/$file" && (cd "$tmp" && echo "$sum" | sha256sum -c --quiet); then
      mkdir -p "$dir" && tar -xJf "$tmp/$file" -C "$dir" --strip-components=1
    fi
    rm -rf "$tmp"
  fi
  if [ -x "$dir/bin/node" ]; then
    export PATH="$dir/bin:$PATH"
    [ -n "${CLAUDE_ENV_FILE:-}" ] && echo "export PATH=\"$dir/bin:\$PATH\"" >> "$CLAUDE_ENV_FILE"
  else
    echo "No se pudo instalar Node 24: el proyecto lo necesita."
  fi
fi

[ -d node_modules ] || npm ci --no-audit --no-fund >/dev/null 2>&1 || echo "Falló «npm ci» en web/."

if command -v pg_ctlcluster >/dev/null; then
  service postgresql start >/dev/null 2>&1
  for _ in 1 2 3 4 5 6 7 8 9 10; do pg_isready -q && break; sleep 1; done
  # Usuario solo de esta máquina, para las pruebas y el entorno local
  su postgres -c "psql -tqc \"SELECT 1 FROM pg_roles WHERE rolname='finanzas'\"" 2>/dev/null | grep -q 1 ||
    su postgres -c "psql -qc \"CREATE ROLE finanzas LOGIN SUPERUSER PASSWORD 'finanzas'\"" >/dev/null 2>&1 ||
    echo "PostgreSQL no está listo: las pruebas de finanzas no correrán aquí."
fi
exit 0
