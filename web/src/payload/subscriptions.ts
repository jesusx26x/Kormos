import crypto from "node:crypto";
import type { Payload } from "payload";
import type { Suscriptore } from "@/payload-types";
import type { BrandSlug } from "@/lib/brands";
import { brandSender, confirmEmail, emailConfigured } from "./emails";
import { LEGAL_VERSION } from "../lib/legal";
import { releaseAttempt, takeAttempt } from "./security/limits";

/**
 * El buzón al que de verdad llega un correo: «ana+1@…» y «a.na@gmail.com» son
 * el de Ana. Sin esto, una sola persona pediría cupones y correos sin límite.
 */
export function mailboxOf(email: string) {
  const [user = "", domain = ""] = email.trim().toLowerCase().split("@");
  const plain = user.split("+")[0];
  return domain === "gmail.com" || domain === "googlemail.com" ? `${plain.replaceAll(".", "")}@gmail.com` : `${plain}@${domain}`;
}

export type SubscribeResult = "ok" | "lleno" | "sin-correo";

/**
 * Guarda la dirección y le manda la confirmación, si le toca. Cada buzón recibe
 * como mucho una cada 10 minutos y tres al mes, y hay un tope diario para todos:
 * el formulario no sirve para llenarle el correo a otra persona.
 */
export async function subscribeAddress(payload: Payload, email: string, brand: BrandSlug | undefined, promo: { percent: number; slots: number } | null, acceptedPromoTerms = false): Promise<SubscribeResult> {
  const find = async () => (await payload.find({ collection: "suscriptores", where: { email: { equals: email } }, limit: 1, overrideAccess: true })).docs[0] as Suscriptore | undefined;
  let sub = await find();
  // Quien ya recibe novedades solo vuelve a confirmar para pedir su cupón
  const claims = promo && acceptedPromoTerms && !sub?.couponNumber;
  if (sub?.status === "activo" && !claims) return "ok";

  const mailbox = mailboxOf(email);
  if (!(await takeAttempt(payload, "suscribir-correo", mailbox)) || !(await takeAttempt(payload, "suscribir-correo-mes", mailbox))) return "ok";
  if (!(await takeAttempt(payload, "suscribir-todos", "todos"))) return "lleno";

  // Cuándo aceptó y qué texto: es la prueba del permiso para escribirle
  const accepted = { acceptedAt: new Date().toISOString(), acceptedVersion: LEGAL_VERSION, acceptedPromoTerms: acceptedPromoTerms || Boolean(sub?.acceptedPromoTerms) };
  // Dos envíos a la vez: el segundo no puede crearla otra vez y usa la que ya está
  sub ??= await payload.create({ collection: "suscriptores", data: { email, brand, status: "pendiente", ...accepted }, overrideAccess: true }).catch(async (err: unknown) => {
    const existing = await find();
    if (existing) return existing;
    throw err;
  });
  if (!emailConfigured() || !sub.token) return "ok";
  // Quien se dio de baja sigue de baja hasta confirmar desde su propio correo
  await payload.update({ collection: "suscriptores", id: sub.id, data: { confirmationSentAt: new Date().toISOString(), ...accepted }, overrideAccess: true });
  try {
    await payload.sendEmail({ to: email, ...(await brandSender(payload, brand)), ...confirmEmail(sub.token, promo) });
    return "ok";
  } catch (err) {
    payload.logger.error({ err }, "Correo de confirmación fallido");
    // No llegó nada: puede volver a intentarlo ya, sin esperar los 10 minutos
    await Promise.all([releaseAttempt(payload, "suscribir-correo", mailbox), releaseAttempt(payload, "suscribir-correo-mes", mailbox)]);
    return "sin-correo";
  }
}

/** Un enlace de confirmación sirve si no se dio de baja, o si volvió a pedirlo después de darse de baja. */
export const canConfirm = (sub: Pick<Suscriptore, "status" | "confirmationSentAt" | "unsubscribedAt">) =>
  sub.status !== "baja" || Date.parse(sub.confirmationSentAt ?? "") > Date.parse(sub.unsubscribedAt ?? "");

/**
 * El cupón es para quien aceptó sus condiciones. A quien se suscribió antes de que
 * existiera esa casilla se le ofreció en el mismo correo, y se le respeta.
 */
export const wantsCoupon = (sub: Pick<Suscriptore, "acceptedAt" | "acceptedPromoTerms" | "couponNumber">) => Boolean(sub.acceptedPromoTerms || sub.couponNumber || !sub.acceptedAt);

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
