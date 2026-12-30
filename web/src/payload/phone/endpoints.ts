import { APIError, type Endpoint, type PayloadHandler, type PayloadRequest } from "payload";
import QRCode from "qrcode";
import { recordAudit } from "../audit/record";
import { SITE } from "../emails";
import { requireOwnPassword } from "../security/account";
import { takeAttempt } from "../security/limits";
import { notifyAccessChange } from "../security/notices";
import { clearAttempts, loadUser, LOCKED_MESSAGE, matchCode, reserveAttempt, spendCode, WRONG_MESSAGE } from "../twoStep/login";
import { normalizeCode } from "../twoStep/totp";
import { answer, entryToApprove, entryWaiting } from "./approvals";
import { deviceName } from "./device";
import { forgetEntries, MAX_PHONES, notifyPhones, phoneKey, phonesOf } from "./phones";
import { readSubscription, sendNotice, siteKeys } from "./push";

const fail = (message: string, status = 400) => new APIError(message, status, null, true);
const EXPIRED = "Este aviso ya venció o ya se respondió. Vuelve a entrar para recibir otro.";
const TEST = { title: "Los avisos funcionan", body: "Aquí te llegará la solicitud cada vez que entres al panel." };
const NO_STORE = { headers: { "Cache-Control": "no-store" } };

const read = async (req: PayloadRequest) => ((await req.json?.().catch(() => null)) ?? {}) as Record<string, unknown>;

async function ownUser(req: PayloadRequest) {
  if (!req.user) throw fail("Inicia sesión en el panel.", 401);
  return loadUser(req.payload, req.user.id);
}

const list: PayloadHandler = async (req) => {
  const user = await ownUser(req);
  const { endpoint } = await read(req);
  const here = typeof endpoint === "string" ? phoneKey(user.id, endpoint) : null;
  const phones = (await phonesOf(req.payload, user.id)).map(({ id, label, createdAt, key }) => ({ id, label, createdAt, here: key === here }));
  const address = `${SITE}/admin/account`;
  return Response.json({ phones, publicKey: siteKeys(req.payload).publicKey, address, qr: await QRCode.toDataURL(address, { margin: 1, width: 360 }) }, NO_STORE);
};

const add: PayloadHandler = async (req) => {
  const user = await ownUser(req);
  if (!user.twoStepEnabled) throw fail("Activa primero la verificación en dos pasos.", 409);
  const body = await read(req);
  await requireOwnPassword(req, body.password);
  const subscription = readSubscription(body.subscription);
  if (!subscription) throw fail("Este navegador no puede recibir los avisos. Prueba con Chrome, o con Safari en iPhone.");
  const key = phoneKey(user.id, subscription.endpoint);
  const phones = await phonesOf(req.payload, user.id);
  const known = phones.find((p) => p.key === key);
  if (!known && phones.length >= MAX_PHONES) throw fail(`Ya tienes ${MAX_PHONES} celulares. Quita uno para agregar este.`, 409);
  // Un celular nuevo es otra forma de pasar el segundo paso: sin pedir el código, quien
  // supiera la contraseña y encontrara el panel abierto se quedaría entrando con el suyo
  if (!(await reserveAttempt(req.payload, user.id))) throw fail(LOCKED_MESSAGE, 429);
  const match = matchCode(req.payload, user, normalizeCode(body.code));
  if (!match) throw fail(WRONG_MESSAGE);
  // Se prueba antes de guardarlo: si no llega, más vale saberlo ahora que al entrar
  if ((await sendNotice(req.payload, subscription, TEST, 60)) !== "sent") throw fail("No se pudo enviar el aviso de prueba a este celular. Inténtalo de nuevo.", 502);
  // Al final, para no gastar el código si el aviso no llegó
  if (!(await spendCode(req.payload, user, match, req))) throw fail(WRONG_MESSAGE);
  await clearAttempts(req.payload, user.id, req);

  const label = deviceName(req.headers);
  const data = { userId: user.id, key, label, subscription: req.payload.encrypt(JSON.stringify(subscription)) };
  if (known) await req.payload.update({ collection: "celulares", id: known.id, data, overrideAccess: true, req });
  else await req.payload.create({ collection: "celulares", data, overrideAccess: true, req });
  await recordAudit(req, { action: "dos-pasos", collection: "usuarios", docId: user.id, title: user.email, summary: `Activó los avisos para entrar en ${label}.` });
  await notifyAccessChange(req, [user.email], `Se activaron los avisos para aprobar tus entradas en un celular (${label}). Si no fuiste tú, quítalo en «Tu cuenta» además de cambiar la contraseña.`);
  return Response.json({ message: "Listo. Te enviamos un aviso de prueba." });
};

const remove: PayloadHandler = async (req) => {
  const user = await ownUser(req);
  const { id, password } = await read(req);
  await requireOwnPassword(req, password);
  const phone = (await phonesOf(req.payload, user.id)).find((p) => p.id === id);
  if (!phone) throw fail("Ese celular ya no está en la lista.", 404);
  await req.payload.delete({ collection: "celulares", id: phone.id, overrideAccess: true, req });
  await forgetEntries(req.payload, user.id, req);
  await recordAudit(req, { action: "dos-pasos", collection: "usuarios", docId: user.id, title: user.email, summary: `Quitó los avisos para entrar de ${phone.label}.` });
  await notifyAccessChange(req, [user.email], `Se quitaron los avisos para aprobar tus entradas de un celular (${phone.label}).`);
  return Response.json({ message: "Listo. Ese celular ya no recibe avisos." });
};

const test: PayloadHandler = async (req) => {
  const user = await ownUser(req);
  if (!(await takeAttempt(req.payload, "aviso-prueba", String(user.id)))) throw fail("Ya enviaste varias pruebas. Espera 15 minutos.", 429);
  const phones = await phonesOf(req.payload, user.id);
  if ((await notifyPhones(req.payload, phones, TEST, 60)) === 0) throw fail("El aviso no llegó. Quita el celular de la lista y vuelve a activarlo desde él.", 502);
  return Response.json({ message: "Aviso enviado. Mira tu celular." });
};

// Las tres siguientes no piden sesión: quien llama trae la clave secreta de esa entrada

/** La pantalla que espera pregunta si ya respondieron. */
const status: PayloadHandler = async (req) => Response.json({ status: (await entryWaiting(req.payload, (await read(req)).wait))?.status ?? "vencida" }, NO_STORE);

const show: PayloadHandler = async (req) => {
  const entry = await entryToApprove(req.payload, (await read(req)).approval);
  if (entry?.status !== "pendiente") throw fail(EXPIRED, 410);
  return Response.json({ from: entry.from }, NO_STORE);
};

const respond: PayloadHandler = async (req) => {
  const { approval, number, deny } = await read(req);
  const entry = await entryToApprove(req.payload, approval);
  if (!entry) throw fail(EXPIRED, 410);
  const right = deny !== true && String(number ?? "").trim() === entry.number;
  if (!(await answer(req.payload, entry, right ? "aprobada" : "rechazada"))) throw fail(EXPIRED, 410);
  if (right) return Response.json({ message: "Listo. Ya puedes seguir en la pantalla donde estabas entrando." });

  const user = await loadUser(req.payload, entry.userId);
  const summary = deny === true ? `Rechazó desde el celular una entrada (${entry.from}).` : `Escribió en el celular un número equivocado y no se dejó entrar (${entry.from}).`;
  await recordAudit(req, { action: "dos-pasos", collection: "usuarios", docId: user.id, title: user.email, actor: user, summary });
  if (deny !== true) throw fail("El número no coincide, así que no se dejó entrar. Vuelve a empezar en la otra pantalla.");
  await notifyAccessChange(req, [user.email], `Rechazaste una entrada al panel (${entry.from}). Quien lo intentó sabe tu contraseña: cámbiala cuanto antes.`);
  return Response.json({ message: "Entrada rechazada: nadie entró. Quien lo intentó sabe tu contraseña, así que cámbiala cuanto antes." });
};

export const phoneEndpoints: Endpoint[] = [
  { path: "/celulares/lista", method: "post", handler: list },
  { path: "/celulares/agregar", method: "post", handler: add },
  { path: "/celulares/quitar", method: "post", handler: remove },
  { path: "/celulares/probar", method: "post", handler: test },
  { path: "/entrada/estado", method: "post", handler: status },
  { path: "/entrada/ver", method: "post", handler: show },
  { path: "/entrada/responder", method: "post", handler: respond },
];
