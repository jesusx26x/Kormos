import "server-only";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import type { Payload } from "payload";
import type { Suscriptore } from "@/payload-types";
import { brandSender, couponEmail, emailConfigured, legalSender } from "@/payload/emails";
import { assignCoupon, couponCode, wantsCoupon } from "@/payload/subscriptions";
import { cms } from "./payload";

export type Promotion = { percent: number; slots: number; given: number; remaining: number; terms: string | null };

const COUNT_WHERE = { couponNumber: { exists: true } } as const;

/** La promoción activa con los cupos que quedan, o null si no hay ninguna. */
export async function getPromotion(): Promise<Promotion | null> {
  "use cache";
  cacheLife("max");
  cacheTag("promocion");

  const payload = await cms();
  const promo = await payload.findGlobal({ slug: "promocion", depth: 0 });
  if (!promo.active) return null;
  const { totalDocs: given } = await payload.count({ collection: "suscriptores", where: COUNT_WHERE, overrideAccess: true });
  return { percent: promo.percent, slots: promo.slots, given, remaining: Math.max(0, promo.slots - given), terms: promo.terms?.trim() || null };
}

export type Coupon = { number: number; slots: number; percent: number };

/** Entrega el siguiente cupón a quien acaba de confirmar su suscripción y se lo manda por correo. */
export async function grantCoupon(payload: Payload, sub: Suscriptore): Promise<Coupon | null> {
  const promo = await payload.findGlobal({ slug: "promocion", depth: 0 });
  if (!promo.active || !sub.token || !wantsCoupon(sub)) return null;
  const owner = await assignCoupon(payload, sub, promo.slots);
  if (!owner?.couponNumber) return null;
  try {
    revalidateTag("promocion", { expire: 0 });
  } catch {
    // Fuera de una petición de Next no hay caché que invalidar
  }

  const coupon = { number: owner.couponNumber, slots: promo.slots, percent: promo.percent };
  if (emailConfigured() && !owner.couponSentAt) {
    try {
      await payload.sendEmail({
        to: owner.email,
        ...(await brandSender(payload, "kormos")),
        ...couponEmail({ ...coupon, code: owner.couponCode ?? couponCode(sub.token), email: owner.email, token: sub.token, terms: promo.terms }, await legalSender(payload)),
      });
      await payload.update({ collection: "suscriptores", id: sub.id, data: { couponSentAt: new Date().toISOString() }, overrideAccess: true });
    } catch (err) {
      // El cupón queda asignado; el correo se reintenta si vuelve a confirmar
      console.error("Correo del cupón fallido", err);
    }
  }
  return coupon;
}
