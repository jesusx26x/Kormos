import { APIError, type Endpoint, type PayloadHandler, type PayloadRequest } from "payload";
import QRCode from "qrcode";
import { recordAudit } from "../audit/record";
import { forgetPhones } from "../phone/phones";
import { canManageFinance, isDirection } from "../roles";
import { requireOwnPassword } from "../security/account";
import { notifyAccessChange } from "../security/notices";
import { clearAttempts, loadUser, LOCKED_MESSAGE, matchCode, reserveAttempt, saveUser, spendCode, WRONG_MESSAGE } from "./login";
import { hashRecoveryCode, matchStep, newRecoveryCodes, newSecret, normalizeCode, otpauthUrl } from "./totp";

const ISSUER = "Grupo Arpad";
const OFF = { twoStepEnabled: false, twoStepSecret: null, twoStepPending: null, twoStepRecovery: null, twoStepLastStep: null };

const fail = (message: string, status: number) => new APIError(message, status, null, true);

async function ownUser(req: PayloadRequest) {
  if (!req.user) throw fail("Inicia sesión en el panel.", 401);
  return loadUser(req.payload, req.user.id);
}

const readBody = async (req: PayloadRequest) => ((await req.json?.().catch(() => null)) ?? {}) as { code?: unknown; password?: unknown };
const readCode = async (req: PayloadRequest) => normalizeCode((await readBody(req)).code);

/** Clave nueva y su código QR. No cambia nada hasta que se confirma con un código. */
const start: PayloadHandler = async (req) => {
  const user = await ownUser(req);
  if (user.twoStepEnabled) throw fail("La verificación en dos pasos ya está activa.", 409);
  // Si no, quien encuentre una sesión abierta activaría la suya y se quedaría con la cuenta
  await requireOwnPassword(req, (await readBody(req)).password);
  const secret = newSecret();
  await saveUser(req.payload, user, { twoStepPending: req.payload.encrypt(secret) }, req);
  const qr = await QRCode.toDataURL(otpauthUrl(secret, user.email, ISSUER), { margin: 1, width: 440 });
  return Response.json({ secret, qr }, { headers: { "Cache-Control": "no-store" } });
};

const enable: PayloadHandler = async (req) => {
  const user = await ownUser(req);
  if (user.twoStepEnabled) throw fail("La verificación en dos pasos ya está activa.", 409);
  if (!user.twoStepPending) throw fail("Vuelve a empezar: no hay ninguna clave pendiente.", 400);
  if (!(await reserveAttempt(req.payload, user.id))) throw fail(LOCKED_MESSAGE, 429);
  const step = matchStep(req.payload.decrypt(user.twoStepPending), await readCode(req));
  if (step === null) throw fail(WRONG_MESSAGE, 400);

  const codes = newRecoveryCodes();
  const sid = (req.user as { _sid?: string })._sid;
  const active = {
    twoStepEnabled: true,
    twoStepSecret: user.twoStepPending,
    twoStepPending: null,
    twoStepRecovery: codes.map(hashRecoveryCode),
    twoStepLastStep: step,
    // Las sesiones abiertas en otros aparatos se abrieron sin código: se cierran
    sessions: (user.sessions ?? []).filter((s) => s.id === sid),
  };
  await saveUser(req.payload, user, active, req);
  await clearAttempts(req.payload, user.id, req);
  await recordAudit(req, { action: "dos-pasos", collection: "usuarios", docId: user.id, title: user.email, summary: "Activó la verificación en dos pasos." });
  await notifyAccessChange(req, [user.email], "Se activó la verificación en dos pasos.");
  return Response.json({ codes }, { headers: { "Cache-Control": "no-store" } });
};

const disable: PayloadHandler = async (req) => {
  const user = await ownUser(req);
  if (!user.twoStepEnabled) throw fail("La verificación en dos pasos no está activa.", 409);
  if (!(await reserveAttempt(req.payload, user.id))) throw fail(LOCKED_MESSAGE, 429);
  const match = matchCode(req.payload, user, await readCode(req));
  if (!match || !(await spendCode(req.payload, user, match, req))) throw fail(WRONG_MESSAGE, 400);
  await saveUser(req.payload, user, OFF, req);
  await forgetPhones(req.payload, user.id, req);
  await clearAttempts(req.payload, user.id, req);
  await recordAudit(req, { action: "dos-pasos", collection: "usuarios", docId: user.id, title: user.email, summary: "Desactivó la verificación en dos pasos." });
  await notifyAccessChange(req, [user.email], "Se desactivó la verificación en dos pasos.");
  return Response.json({ message: "Verificación desactivada." });
};

/** Alguien perdió el celular y los códigos: Dirección la quita y esa persona la vuelve a activar. */
const reset: PayloadHandler = async (req) => {
  if (!isDirection(req.user) || !canManageFinance(req.user)) {
    throw fail("Solo Dirección, con su propia verificación en dos pasos activa, puede hacer esto.", 403);
  }
  const id = Number(req.routeParams?.id);
  if (id === req.user!.id) throw fail("Para tu propio usuario usa «Desactivar» con tu código.", 400);
  const user = await loadUser(req.payload, id).catch(() => null);
  if (!user) throw fail("No se encontró el usuario.", 404);
  if (!user.twoStepEnabled) throw fail("Ese usuario no la tiene activa.", 409);
  await requireOwnPassword(req, (await readBody(req)).password);
  await saveUser(req.payload, user, { ...OFF, sessions: [] }, req);
  await forgetPhones(req.payload, id, req);
  await clearAttempts(req.payload, id, req);
  await recordAudit(req, { action: "dos-pasos", collection: "usuarios", docId: id, title: user.email, summary: "Dirección quitó la verificación en dos pasos." });
  await notifyAccessChange(req, [user.email], "Dirección quitó la verificación en dos pasos y cerró las sesiones abiertas.");
  return Response.json({ message: "Listo. Esa persona ya puede entrar con su contraseña y debe volver a activarla." });
};

export const twoStepEndpoints: Endpoint[] = [
  { path: "/dos-pasos/iniciar", method: "post", handler: start },
  { path: "/dos-pasos/activar", method: "post", handler: enable },
  { path: "/dos-pasos/desactivar", method: "post", handler: disable },
  { path: "/:id/dos-pasos/restablecer", method: "post", handler: reset },
];
