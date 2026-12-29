import type { PayloadRequest } from "payload";
import { emailConfigured, securityEmail } from "../emails";

/**
 * Avisa por correo de un cambio en el acceso de alguien: si no fue esa persona,
 * se entera a tiempo. Un fallo del correo no deshace el cambio.
 */
export async function notifyAccessChange(req: PayloadRequest, emails: (string | null | undefined)[], change: string) {
  if (!emailConfigured()) return;
  for (const to of new Set(emails.filter((e): e is string => Boolean(e)))) {
    await req.payload.sendEmail({ to, ...securityEmail(change) }).catch((err: unknown) => req.payload.logger.error({ err }, "Aviso de seguridad fallido"));
  }
}
