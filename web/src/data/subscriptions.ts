"use server";

import { headers } from "next/headers";
import { canConfirm, subscribeAddress } from "@/payload/subscriptions";
import type { BrandSlug } from "@/lib/brands";
import { clientIp, takeAttempt } from "@/payload/security/limits";
import { getPromotion, grantCoupon, type Coupon } from "./promotion";
import { cms } from "./payload";

export type SubscribeState = {
  status: "idle" | "ok" | "error";
  message: string;
};

const EMAIL = /^[^\s@<>"'()]+@[^\s@<>"'()]+\.[^\s@<>"'()]{2,}$/;
const error = (message: string): SubscribeState => ({ status: "error", message });
const BRANDS: BrandSlug[] = ["arpad", "kormos", "aracena"];
// Nadie llega al pie, escribe su correo y pulsa el botón en menos de esto
const MIN_FILL_MS = 1500;
const OK: SubscribeState = { status: "ok", message: "¡Gracias! Si todavía no estabas en la lista, en unos minutos te llega un correo para confirmar. Mira también en la carpeta de no deseados." };

/**
 * Guarda el correo del pie del sitio como "por confirmar" y manda el correo de
 * confirmación: nadie recibe avisos por haber escrito su dirección otra persona.
 * Responde siempre igual para no revelar quién está suscrito.
 */
export async function subscribe(_prev: SubscribeState, form: FormData): Promise<SubscribeState> {
  // Campo trampa: las personas no lo ven, los robots lo llenan
  if (String(form.get("sitio_web") ?? "")) return OK;
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return error("Escribe un correo válido, por ejemplo nombre@correo.com.");
  if (form.get("privacidad") !== "si") return error("Para suscribirte, acepta la política de privacidad.");
  const wantsCoupon = form.get("cupon") === "si";
  if (wantsCoupon && form.get("condiciones") !== "si") return error("Para recibir el cupón, acepta sus condiciones.");
  if (!(Number(form.get("tiempo")) >= MIN_FILL_MS)) return error("No pudimos comprobar el envío. Vuelve a pulsar el botón.");
  const brandValue = String(form.get("brand") ?? "");
  const brand = BRANDS.includes(brandValue as BrandSlug) ? (brandValue as BrandSlug) : undefined;

  try {
    const payload = await cms();
    const ip = clientIp(await headers());
    if (ip && !(await takeAttempt(payload, "suscribir-ip", ip))) return error("Recibimos muchas suscripciones desde tu conexión. Inténtalo de nuevo en una hora.");
    const promo = wantsCoupon ? await getPromotion() : null;
    const result = await subscribeAddress(payload, email, brand, promo?.remaining ? promo : null, wantsCoupon);
    if (result === "lleno") return error("Hoy recibimos muchas suscripciones. Inténtalo de nuevo mañana.");
    return result === "sin-correo" ? error("No pudimos enviarte el correo de confirmación. Inténtalo de nuevo en un momento.") : OK;
  } catch (err) {
    console.error("Suscripción fallida", err);
    return error("No pudimos guardar tu correo. Inténtalo de nuevo en un momento.");
  }
}

export type TokenState = { status: "idle" | "ok" | "error"; coupon?: Coupon | null };

async function setStatusByToken(form: FormData, status: "activo" | "baja"): Promise<TokenState> {
  const token = String(form.get("token") ?? "");
  if (!token) return { status: "error" };
  try {
    const payload = await cms();
    const { docs } = await payload.find({ collection: "suscriptores", where: { token: { equals: token } }, limit: 1, overrideAccess: true });
    const sub = docs[0];
    if (!sub) return { status: "error" };
    // Un enlace viejo no reactiva a quien se dio de baja: tiene que suscribirse otra vez
    if (status === "activo" && !canConfirm(sub)) return { status: "error" };
    const confirming = status === "activo" && (sub.status !== "activo" || (sub.acceptedPromoTerms && !sub.couponNumber));
    if (sub.status !== status) await payload.update({ collection: "suscriptores", id: sub.id, data: { status }, overrideAccess: true });
    // Cupón de la promoción: a quien confirma y lo pidió, o a quien ya lo tenía
    // pero no le llegó el correo
    const coupon = confirming || (status === "activo" && sub.couponNumber && !sub.couponSentAt) ? await grantCoupon(payload, sub) : null;
    return { status: "ok", coupon };
  } catch (err) {
    console.error("Cambio de suscripción fallido", err);
    return { status: "error" };
  }
}

/** Confirmación desde el correo (con botón: los lectores de correo abren los enlaces solos). */
export async function confirmSubscription(_prev: TokenState, form: FormData): Promise<TokenState> {
  return setStatusByToken(form, "activo");
}

/** Baja desde el enlace del correo. */
export async function unsubscribe(_prev: TokenState, form: FormData): Promise<TokenState> {
  return setStatusByToken(form, "baja");
}
