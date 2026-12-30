import crypto from "node:crypto";
import type { Payload } from "payload";
import { generateRequestDetails } from "web-push";
import { SITE } from "../emails";

// Avisos al celular por el sistema del propio navegador (Web Push): sin
// servicios de pago, y cifrados de aquí al aparato, así que ni Google ni Apple los leen.
const TIMEOUT_MS = 4000;

/**
 * Los únicos destinos posibles son los de los navegadores. La dirección la manda
 * el navegador de la persona: sin esta lista, serviría para que el servidor
 * hiciera peticiones a donde alguien quisiera.
 */
const SERVICES = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };

export function readSubscription(value: unknown): Subscription | null {
  const { endpoint, keys } = (value ?? {}) as Partial<Subscription>;
  if (typeof endpoint !== "string" || endpoint.length > 2000 || typeof keys?.p256dh !== "string" || typeof keys.auth !== "string") return null;
  if (keys.p256dh.length > 200 || keys.auth.length > 100 || !URL.canParse(endpoint)) return null;
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.port || !SERVICES.some((s) => s.test(url.hostname))) return null;
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

let cached: { secret: string; publicKey: string; privateKey: string } | undefined;
/** Las claves con que el sitio firma sus avisos salen de la clave del panel: no hay otra que guardar ni que perder. */
export function siteKeys(payload: Payload) {
  if (cached?.secret === payload.secret) return cached;
  const curve = crypto.createECDH("prime256v1");
  curve.setPrivateKey(Buffer.from(crypto.hkdfSync("sha256", payload.secret, "", "avisos-al-celular", 32)));
  cached = {
    secret: payload.secret,
    publicKey: curve.getPublicKey().toString("base64url"),
    // Si empieza por ceros, Node los quita: la clave mide siempre 32 bytes
    privateKey: Buffer.from(curve.getPrivateKey("hex").padStart(64, "0"), "hex").toString("base64url"),
  };
  return cached;
}

export type Notice = { title: string; body: string; approval?: string };

/** «gone»: el celular ya no recibe avisos (se desinstaló o se quitó el permiso). */
export async function sendNotice(payload: Payload, subscription: Subscription, notice: Notice, ttlSeconds: number): Promise<"sent" | "gone" | "failed"> {
  try {
    const { publicKey, privateKey } = siteKeys(payload);
    const { endpoint, method, headers, body } = generateRequestDetails(subscription, JSON.stringify(notice), {
      vapidDetails: { subject: SITE.startsWith("https://") ? SITE : "https://grupoarpad.com", publicKey, privateKey },
      TTL: ttlSeconds,
      urgency: "high",
    });
    // El tamaño lo pone fetch
    const sent = Object.entries(headers).flatMap(([name, value]): [string, string][] => (name === "Content-Length" ? [] : [[name, String(value)]]));
    const res = await fetch(endpoint, { method, headers: sent, body: new Uint8Array(body!), redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.ok) return "sent";
    if (res.status === 404 || res.status === 410) return "gone";
    payload.logger.error({ status: res.status, service: new URL(endpoint).hostname }, "El aviso al celular no se entregó");
  } catch (err) {
    payload.logger.error({ reason: err instanceof Error ? err.message : String(err) }, "El aviso al celular no se entregó");
  }
  return "failed";
}
