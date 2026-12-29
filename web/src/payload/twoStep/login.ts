import {
  APIError,
  commitTransaction,
  type CollectionBeforeLoginHook,
  type CollectionBeforeOperationHook,
  type Payload,
  type PayloadRequest,
} from "payload";
import type { Usuario } from "@/payload-types";
import { recordAudit } from "../audit/record";
import { hashRecoveryCode, matchStep, normalizeCode } from "./totp";

const MAX_ATTEMPTS = 5;
const ATTEMPTS_WINDOW_MS = 15 * 60 * 1000;

type Match = { kind: "totp"; step: number } | { kind: "recovery"; hash: string };
type Check = { status: "missing" | "locked" | "wrong" } | { status: "ok"; userId: number; match: Match };

export const LOCKED_MESSAGE = "Demasiados códigos incorrectos. Espera 15 minutos y vuelve a intentarlo.";
export const WRONG_MESSAGE = "El código no es correcto o ya se usó. Espera al siguiente código de tu aplicación.";

/** El usuario con sus claves de dos pasos, que Payload nunca entrega por la API. */
export const loadUser = (payload: Payload, id: number, req?: PayloadRequest) =>
  payload.findByID({ collection: "usuarios", id, depth: 0, showHiddenFields: true, overrideAccess: true, req }) as Promise<Usuario>;

/**
 * Guarda directo en la base, sin pasar por los permisos ni los ganchos. El
 * correo acompaña siempre: al cambiar las sesiones, Payload reescribe la fila
 * y sin él la base la rechaza.
 */
export const saveUser = (payload: Payload, { id, email }: Usuario, data: Record<string, unknown>, req: PayloadRequest) =>
  payload.db.updateOne({ collection: "usuarios", id, data: { email, ...data }, req });

/**
 * Apunta el intento ANTES de comprobar el código y dice si todavía le quedan.
 * Así, cien peticiones a la vez no consiguen cien intentos. Va sin `req`: el
 * apunte se guarda aunque la entrada termine en error.
 */
export async function reserveAttempt(payload: Payload, userId: number) {
  const since = new Date(Date.now() - ATTEMPTS_WINDOW_MS).toISOString();
  await payload.delete({
    collection: "intentos-codigo",
    where: { and: [{ userId: { equals: userId } }, { createdAt: { less_than_equal: since } }, { used: { exists: false } }] },
    overrideAccess: true,
  });
  await payload.create({ collection: "intentos-codigo", data: { userId }, overrideAccess: true });
  const { totalDocs } = await payload.count({
    collection: "intentos-codigo",
    where: { and: [{ userId: { equals: userId } }, { createdAt: { greater_than: since } }, { used: { exists: false } }] },
    overrideAccess: true,
  });
  return totalDocs <= MAX_ATTEMPTS;
}

export const clearAttempts = (payload: Payload, userId: number, req?: PayloadRequest) =>
  payload.delete({ collection: "intentos-codigo", where: { and: [{ userId: { equals: userId } }, { used: { exists: false } }] }, overrideAccess: true, req });

export function matchCode(payload: Payload, user: Usuario, code: string): Match | null {
  if (/^\d{6}$/.test(code)) {
    if (!user.twoStepSecret) return null;
    const step = matchStep(payload.decrypt(user.twoStepSecret), code);
    return step !== null && step > (user.twoStepLastStep ?? 0) ? { kind: "totp", step } : null;
  }
  const hash = hashRecoveryCode(code);
  return recoveryHashes(user).includes(hash) ? { kind: "recovery", hash } : null;
}

const recoveryHashes = (user: Usuario) => (Array.isArray(user.twoStepRecovery) ? (user.twoStepRecovery as string[]) : []);

/**
 * Cada código sirve una sola vez. Devuelve false si ya se gastó, aunque sea en
 * otra petición que llega a la vez: la base no admite dos veces el mismo `used`.
 */
export async function spendCode(payload: Payload, user: Usuario, match: Match, req: PayloadRequest) {
  const used = `${user.id}:${match.kind}:${match.kind === "totp" ? match.step : match.hash}`;
  try {
    await payload.create({ collection: "intentos-codigo", data: { userId: user.id, used }, overrideAccess: true, req });
  } catch (err) {
    // Por su contenido y no con instanceof: compilada, la clase no siempre es la misma
    const invalid = (err as { data?: { errors?: { path?: string }[] } }).data?.errors;
    if (invalid?.some((e) => e.path === "used")) return false;
    throw err;
  }
  const data = match.kind === "totp" ? { twoStepLastStep: match.step } : { twoStepRecovery: recoveryHashes(user).filter((h) => h !== match.hash) };
  await saveUser(payload, user, data, req);
  return true;
}

/**
 * Antes de comprobar la contraseña se comprueba el código, pero el resultado
 * no se dice todavía: quien no sepa la contraseña no puede averiguar si la
 * cuenta tiene la verificación activa.
 */
export const checkCodeBeforeLogin: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  const flow = operation as string;
  if (flow === "resetPassword") req.context.authFlow = "reset";
  if (flow !== "login") return args;
  req.context.authFlow = "login";
  req.context.twoStep = { status: "missing" } satisfies Check;

  const data = (args as unknown as { data?: { email?: unknown } }).data;
  const code = normalizeCode((req.data as { code?: unknown } | undefined)?.code);
  const email = typeof data?.email === "string" ? data.email.toLowerCase().trim() : "";
  if (!code || !email) return args;

  const { docs } = await req.payload.find({
    collection: "usuarios",
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
    req,
  });
  const user = docs[0] as Usuario | undefined;
  if (!user?.twoStepEnabled) return args;

  let check: Check = { status: "locked" };
  if (await reserveAttempt(req.payload, user.id)) {
    const match = matchCode(req.payload, user, code);
    check = match ? { status: "ok", userId: user.id, match } : { status: "wrong" };
  }
  req.context.twoStep = check;
  return args;
};

/**
 * Último control antes de dar la sesión. Payload pasa por aquí al entrar y
 * también al recuperar la contraseña, que de otro modo abriría la sesión sin
 * pedir el código. Ante cualquier duda, no se entra.
 */
export const requireCodeOnLogin: CollectionBeforeLoginHook = async ({ req, user }) => {
  const { payload } = req;
  const current = await loadUser(payload, user.id as number, req);
  const entry = { collection: "usuarios", docId: current.id, title: current.email, actor: current } as const;

  if (req.context.authFlow === "reset") {
    await recordAudit(req, { ...entry, action: "clave" });
    if (!current.twoStepEnabled) return user;
    // La contraseña nueva se guarda, pero la sesión se abre con el código, como siempre
    await saveUser(payload, current, { sessions: [] }, req);
    await commitTransaction(req);
    throw new APIError("Tu contraseña ya cambió. Vuelve a la entrada y usa la nueva contraseña con tu código.", 403, { step: "login" }, true);
  }

  if (current.twoStepEnabled) {
    const check = req.context.twoStep as Check | undefined;
    if (!check || check.status === "missing") {
      throw new APIError("Escribe el código de 6 dígitos de tu aplicación.", 401, { step: "code" }, true);
    }
    if (check.status === "locked") throw new APIError(LOCKED_MESSAGE, 429, { step: "code" }, true);
    if (check.status !== "ok" || check.userId !== current.id || !(await spendCode(payload, current, check.match, req))) {
      throw new APIError(WRONG_MESSAGE, 401, { step: "code" }, true);
    }
    await clearAttempts(payload, current.id, req);
  }
  await recordAudit(req, { ...entry, action: "entrada" });
  return user;
};
