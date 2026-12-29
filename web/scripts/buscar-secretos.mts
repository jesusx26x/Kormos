// Busca claves, contraseñas y datos que no deben estar en el repositorio, que es
// público. Mira los archivos que git sube, también los nuevos sin guardar.
//
// Uso:  npm run secretos                 (todo el repositorio)
//       npm run secretos -- a.ts b.ts    (solo esos archivos)
//
// Nunca escribe el valor encontrado: solo dónde está y de qué tipo es.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const RULES: { kind: string; pattern: RegExp; allow?: (match: RegExpMatchArray) => boolean }[] = [
  { kind: "clave privada", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  {
    kind: "base de datos con contraseña",
    pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/([^\s:@/"'`]+):([^\s@"'`]+)@([^\s/:"'`]+)/g,
    // Las bases locales y los ejemplos con huecos no abren nada
    allow: ([, , password, host]) => /^(127\.0\.0\.1|localhost|HOST|host|servidor)$/.test(host) || /^(\$|<|\.\.\.|x+$|CLAVE$|PASSWORD$|contraseña$)/i.test(password),
  },
  { kind: "token de Vercel Blob", pattern: /\bvercel_blob_rw_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/g },
  { kind: "clave de Resend", pattern: /\bre_[A-Za-z0-9]{8,}_?[A-Za-z0-9]{12,}\b/g },
  { kind: "clave de AWS o S3", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: "clave de Google", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: "token de GitHub", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/g },
  { kind: "clave de una API", pattern: /\b(?:sk|pk|rk)[-_](?:live|test|ant|proj)[-_][A-Za-z0-9_-]{16,}\b/g },
  { kind: "token de Slack", pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: "sesión firmada (JWT)", pattern: /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\b/g },
  {
    kind: "secreto escrito en el código",
    pattern: /\b(?:PAYLOAD_SECRET|[A-Z_]*(?:TOKEN|PASSWORD|API_KEY|CLAVE|SECRET))\s*[=:]\s*["']?([A-Za-z0-9+/_-]{24,})\b/g,
    allow: ([, value]) => /^[a-z]+(?:-[a-z]+)+$/.test(value) || /^(process|secrets|string)/.test(value),
  },
];
/** Archivos que no deben subirse nunca, digan lo que digan. */
const FORBIDDEN = /(^|\/)(\.env(?!\.example$)[^/]*|[^/]+\.(pem|p12|pfx|key|dump|sql\.gz)|id_(rsa|ed25519))$/;
const BINARY = /\.(png|jpe?g|webp|avif|gif|ico|pdf|ttf|otf|woff2?|zip|mp4|mov|skp|dwg|ai|psd|gz)$/i;

const given = process.argv.slice(2);
const files = given.length
  ? given.map((f) => path.relative(ROOT, path.resolve(f)))
  : execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 }).split("\0").filter(Boolean);

const found: string[] = [];
for (const file of files) {
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
  if (FORBIDDEN.test(file) && !given.length) found.push(`${file}: este tipo de archivo no se sube`);
  if (BINARY.test(file)) continue;
  const text = fs.readFileSync(full, "utf8");
  for (const { kind, pattern, allow } of RULES) {
    for (const match of text.matchAll(pattern)) {
      if (allow?.(match)) continue;
      found.push(`${file}:${text.slice(0, match.index).split("\n").length}: ${kind}`);
    }
  }
}

if (found.length) {
  console.error(`Hay datos que no deben publicarse:\n${found.map((f) => `  ${f}`).join("\n")}\nSácalos del archivo. Si llegaron a subirse, cambia además la clave: borrarla del código no basta.`);
  process.exit(1);
}
console.log(`Sin claves a la vista en ${files.length} archivos.`);
