import { APIError, type CollectionAfterChangeHook, type CollectionBeforeOperationHook, type PayloadRequest } from "payload";
import type { Usuario } from "@/payload-types";
import { canManageFinance, isDirection } from "../roles";
import { loadUser } from "../twoStep/login";
import { takeAttempt } from "./limits";
import { notifyAccessChange } from "./notices";
import { passwordMatches, passwordProblem } from "./password";

const fail = (message: string, status = 400) => new APIError(message, status, null, true);

/** Una sesión abierta en un aparato ajeno no basta para tocar el acceso: hace falta saber la contraseña de quien la abrió. */
export async function requireOwnPassword(req: PayloadRequest, password: unknown) {
  if (!req.user) throw fail("Inicia sesión en el panel.", 401);
  if (typeof password !== "string" || !password) throw fail("Escribe tu contraseña actual para guardar este cambio.");
  if (!(await takeAttempt(req.payload, "clave-actual", String(req.user.id)))) throw fail("Demasiados intentos. Espera 15 minutos y vuelve a intentarlo.", 429);
  if (!(await passwordMatches(await loadUser(req.payload, req.user.id), password))) throw fail("Tu contraseña actual no es correcta.");
}

type Args = { id?: number | string; data?: Partial<Usuario> & { password?: unknown }; overrideAccess?: boolean };

/** Contraseñas nuevas que resistan, y la contraseña actual para crear usuarios o cambiar un correo, una contraseña o un rol. */
export const guardAccount: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  const flow = operation as string;
  const { id, data, overrideAccess } = args as unknown as Args;
  if (!data || !["create", "update", "resetPassword"].includes(flow)) return args;

  const current = flow === "update" && id !== undefined ? await loadUser(req.payload, Number(id)).catch(() => null) : null;
  if (typeof data.password === "string" && data.password) {
    const problem = passwordProblem(data.password, data.email ?? current?.email);
    if (problem) throw fail(problem);
    req.context.passwordChanged = flow === "update";
  }
  if (flow === "resetPassword") return args;

  const confirmation = data.currentPassword;
  delete data.currentPassword;
  // Los programas propios (carga inicial, primer usuario) no pasan por los permisos
  if (overrideAccess || !req.user) return args;
  // Sin una ficha concreta (cambio de varios a la vez) no hay con qué comparar: cuenta como cambio
  const differs = (field: "email" | "role") => data[field] !== undefined && (!current || data[field] !== current[field]);
  // Sin permiso para crear o dar roles no hay nada que confirmar: lo rechazan los permisos (access.ts)
  const manages = isDirection(req.user) && canManageFinance(req.user);
  if (flow === "create" ? manages : data.password || differs("email") || (manages && differs("role"))) await requireOwnPassword(req, confirmation);
  return args;
};

export const notifyAccount: CollectionAfterChangeHook = async ({ doc, operation, previousDoc, req }) => {
  if (operation !== "update") return doc;
  if (previousDoc?.email && previousDoc.email !== doc.email) await notifyAccessChange(req, [previousDoc.email, doc.email], `El correo para entrar pasó a ser ${doc.email}.`);
  if (req.context.passwordChanged === true) await notifyAccessChange(req, [doc.email], "Se cambió la contraseña.");
  return doc;
};
