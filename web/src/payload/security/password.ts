import crypto from "node:crypto";
import { promisify } from "node:util";

const pbkdf2 = promisify(crypto.pbkdf2);

// Las formas en que Payload guarda una contraseña (payload/dist/auth/strategies/local).
// No ofrece cómo comprobarla sin abrir sesión; si cambia, avisa pruebas/acceso.test.mts
const FORMATS = [
  { prefix: "pbkdf2-sha256-v1:", iterations: 600_000, length: 32 },
  { prefix: "pbkdf2-sha256-100k-v1:", iterations: 100_000, length: 32 },
  { prefix: "", iterations: 25_000, length: 512 },
];

/** Dice si es la contraseña del usuario. Sin usuario tarda lo mismo, para no revelar que no existe. */
export async function passwordMatches(user: { hash?: string | null; salt?: string | null } | null | undefined, password: unknown): Promise<boolean> {
  if (typeof password !== "string" || !password || password.length > 1000) return false;
  const stored = user?.hash && user.salt ? user.hash : FORMATS[0].prefix;
  const { prefix, iterations, length } = FORMATS.find((f) => stored.startsWith(f.prefix))!;
  const expected = Buffer.from(stored.slice(prefix.length), "hex");
  const actual = await pbkdf2(password, user?.salt ?? "nadie", iterations, length, "sha256");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export const MIN_PASSWORD = 12;
const COMMON =
  /^(?:mi|la|el|grupo)?(?:password|contrasena|contrasenia|clave|qwerty(?:uiop)?|asdfgh(?:jkl)?|abc(?:def)*|admin(?:istrador)?|usuario|bienvenid[oa]|iloveyou|teamo|tequiero|dominicana?|santodomingo|kormos|arpad|aracena|grupoarpad|kormosdesign|arpadstudio|aracenastudio|letmein|welcome|secret[oa]?)+$/;

/** Por qué una contraseña nueva no sirve, o null si está bien. Largo antes que símbolos raros: es lo que de verdad protege. */
export function passwordProblem(password: string, email?: string | null): string | null {
  if (password.length < MIN_PASSWORD) return `Usa una contraseña de al menos ${MIN_PASSWORD} caracteres. Tres o cuatro palabras seguidas funcionan bien.`;
  if (password.length > 200) return "Esa contraseña es demasiado larga: usa menos de 200 caracteres.";
  const plain = password.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const letters = plain.replace(/[^a-z]/g, "");
  const name = email?.split("@")[0].toLowerCase() ?? "";
  if (new Set(plain).size < 6 || !letters || COMMON.test(letters) || (name.length > 3 && letters === name.replace(/[^a-z]/g, ""))) {
    return "Esa contraseña es fácil de adivinar. Prueba con tres o cuatro palabras que no tengan relación entre sí.";
  }
  return null;
}
