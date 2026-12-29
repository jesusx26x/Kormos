import crypto from "node:crypto";

// Códigos de 6 dígitos que cambian cada 30 s (RFC 6238), los que generan
// Google Authenticator, Microsoft Authenticator, 1Password o las contraseñas de iPhone
const STEP_SECONDS = 30;
const DIGITS = 6;
/** Se acepta el código anterior y el siguiente: el reloj del celular puede ir unos segundos corrido */
const WINDOW = 1;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(bytes: Buffer) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export function fromBase32(text: string) {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of text) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Clave base32 no válida.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

export const newSecret = () => toBase32(crypto.randomBytes(20));

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);

export function codeAt(secret: string, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac("sha1", fromBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS).padStart(DIGITS, "0");
}

const sameText = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** El intervalo al que corresponde el código, o null si no es válido. Quien llama comprueba que no se haya usado ya. */
export function matchStep(secret: string, code: string, now = Date.now()) {
  const current = stepAt(now);
  let match: number | null = null;
  for (let step = current - WINDOW; step <= current + WINDOW; step++) {
    if (sameText(codeAt(secret, step), code)) match = step;
  }
  return match;
}

export const otpauthUrl = (secret: string, account: string, issuer: string) =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;

// ---------------------------------------------------------------- códigos de recuperación

/** "K7QMA-4ZP2X": 50 bits al azar, imposibles de adivinar con el límite de intentos */
export const newRecoveryCodes = (count = 10) =>
  Array.from({ length: count }, () => {
    const code = toBase32(crypto.randomBytes(7)).slice(0, 10);
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  });

/** Lo que la persona escribe, sin espacios ni guiones y en mayúsculas. */
export const normalizeCode = (value: unknown) => (typeof value === "string" ? value.replace(/[\s-]/g, "").toUpperCase().slice(0, 32) : "");

export const hashRecoveryCode = (code: string) => crypto.createHash("sha256").update(normalizeCode(code)).digest("hex");
