import type { AfterErrorHook } from "payload";

/**
 * Compilado para producción, Payload no reconoce los APIError creados en este
 * proyecto (la clase queda duplicada y sin nombre) y responde "An unknown error
 * occurred". Aquí se recupera el mensaje, solo si el error se marcó como público.
 */
export const keepPublicMessage: AfterErrorHook = ({ error, result }) => {
  const { name, isPublic, message, data } = error as Error & { isPublic?: boolean; data?: unknown };
  if (name || isPublic !== true || !message) return;
  const own = { errors: [{ name: "APIError", message, ...(data ? { data } : {}) }] };
  return { response: { ...result, ...own } as never };
};
