import crypto from "node:crypto";
import type { Payload } from "payload";
import type { Suscriptore } from "@/payload-types";
import type { BrandSlug } from "@/lib/brands";
import { brandSender, confirmEmail, emailConfigured } from "./emails";
import { takeAttempt } from "./security/limits";

/**
 * El buzón al que de verdad llega un correo: «ana+1@…» y «a.na@gmail.com» son
 * el de Ana. Sin esto, una sola persona pediría cupones y correos sin límite.
 */
export function mailboxOf(email: string) {
  const [user = "", domain = ""] = email.trim().toLowerCase().split("@");
  const plain = user.split("+")[0];
  return domain === "gmail.com" || domain === "googlemail.com" ? `${plain.replaceAll(".", "")}@gmail.com` : `${plain}@${domain}`;
}

/**
 * Guarda la dirección y le manda la confirmación, si le toca. Cada buzón recibe
 * como mucho una cada 10 minutos y tres al mes, y hay un tope diario para todos:
 * el formulario no sirve para llenarle el correo a otra persona.
 */
export async function subscribeAddress(payload: Payload, email: string, brand: BrandSlug | undefined, promo: { percent: number; slots: number } | null): Promise<"ok" | "lleno"> {
  const find = async () => (await payload.find({ collection: "suscriptores", where: { email: { equals: email } }, limit: 1, overrideAccess: true })).docs[0] as Suscriptore | undefined;
  let sub = await find();
  if (sub?.status === "activo") return "ok";

  const mailbox = mailboxOf(email);
  if (!(await takeAttempt(payload, "suscribir-correo", mailbox)) || !(await takeAttempt(payload, "suscribir-correo-mes", mailbox))) return "ok";
  if (!(await takeAttempt(payload, "suscribir-todos", "todos"))) return "lleno";

  // Dos envíos a la vez: el segundo no puede crearla otra vez y usa la que ya está
  sub ??= await payload.create({ collection: "suscriptores", data: { email, brand, status: "pendiente" }, overrideAccess: true }).catch(async (err: unknown) => {
    const existing = await find();
    if (existing) return existing;
    throw err;
  });
  if (!emailConfigured() || !sub.token) return "ok";
  // Quien se dio de baja sigue de baja hasta confirmar desde su propio correo
  await payload.update({ collection: "suscriptores", id: sub.id, data: { confirmationSentAt: new Date().toISOString() }, overrideAccess: true });
  await payload
    .sendEmail({ to: email, ...(await brandSender(payload, brand)), ...confirmEmail(sub.token, promo) })
    .catch((err: unknown) => payload.logger.error({ err }, "Correo de confirmación fallido"));
  return "ok";
}

/** Un enlace de confirmación sirve si no se dio de baja, o si volvió a pedirlo después de darse de baja. */
export const canConfirm = (sub: Pick<Suscriptore, "status" | "confirmationSentAt" | "unsubscribedAt">) =>
  sub.status !== "baja" || Date.parse(sub.confirmationSentAt ?? "") > Date.parse(sub.unsubscribedAt ?? "");

/** Seis caracteres que salen del enlace personal: no se pueden adivinar ni copiar de otro cupón. */
export const couponCode = (token: string) => crypto.createHash("sha256").update(`${token}:cupon`).digest("hex").slice(0, 6).toUpperCase();

/**
 * Da el primer número libre, uno por buzón. El número es único en la base: si
 * dos personas confirman a la vez, la segunda vuelve a mirar cuál queda.
 */
export async function assignCoupon(payload: Payload, sub: Suscriptore, slots: number): Promise<Suscriptore | null> {
  if (sub.couponNumber) return sub;
  if (!sub.token) return null;
  for (let attempt = 0; attempt <= slots; attempt++) {
    const { docs: owners } = await payload.find({ collection: "suscriptores", where: { couponNumber: { exists: true } }, pagination: false, depth: 0, overrideAccess: true });
    if (owners.some((o) => mailboxOf(o.email) === mailboxOf(sub.email))) return null;
    const taken = new Set(owners.map((o) => o.couponNumber));
    const free = Array.from({ length: slots }, (_, i) => i + 1).find((n) => !taken.has(n));
    if (!free) return null;
    const owner = await payload.update({ collection: "suscriptores", id: sub.id, data: { couponNumber: free, couponCode: couponCode(sub.token) }, overrideAccess: true }).catch(() => null);
    if (owner) return owner;
  }
  return null;
}
