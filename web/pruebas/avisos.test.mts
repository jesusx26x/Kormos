import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { codeAt, stepAt } from "../src/payload/twoStep/totp";
import { errorOf, PASSWORD, startPayload } from "./entorno.mjs";

type App = Awaited<ReturnType<typeof startPayload>>;
type Phone = { endpoint: string; keys: { p256dh: string; auth: string }; ecdh: crypto.ECDH; auth: Buffer };
type Push = { url: string; headers: Headers; body: Buffer };

let app: App;
const realFetch = globalThis.fetch;
let pushes: Push[] = [];
let answerWith = 201;
before(async () => {
  app = await startPayload("avisos");
  // El servicio de avisos del navegador, de mentira: guarda lo que le llega
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    pushes.push({ url: String(url), headers: new Headers(init.headers), body: Buffer.from(init.body as Uint8Array) });
    return new Response(null, { status: answerWith });
  }) as typeof fetch;
});
after(async () => {
  globalThis.fetch = realFetch;
  await app.stop();
});
beforeEach(() => {
  pushes = [];
  answerWith = 201;
});

function newPhone(service = "https://fcm.googleapis.com/fcm/send"): Phone {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { endpoint: `${service}/${crypto.randomUUID()}`, keys: { p256dh: ecdh.getPublicKey("base64url"), auth: auth.toString("base64url") }, ecdh, auth };
}

/** Lo que hace el celular al recibirlo (RFC 8291): así se comprueba que de verdad puede leerlo. */
function openPush({ ecdh, auth }: Phone, body: Buffer) {
  const salt = body.subarray(0, 16);
  const keyLength = body[20];
  const sender = body.subarray(21, 21 + keyLength);
  const sealed = body.subarray(21 + keyLength);
  const hkdf = (secret: Buffer, s: Buffer, info: Buffer, size: number) => Buffer.from(crypto.hkdfSync("sha256", secret, s, info, size));
  const ikm = hkdf(ecdh.computeSecret(sender), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), sender]), 32);
  const decipher = crypto.createDecipheriv("aes-128-gcm", hkdf(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hkdf(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  decipher.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
  return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString()) as { title: string; body: string; approval?: string };
}

let count = 0;
async function person() {
  const p = await app.user("administracion", `avisos${++count}@prueba.test`);
  const { secret } = (await app.request("POST", "/usuarios/dos-pasos/iniciar", { token: p.token, body: { password: PASSWORD } })).json as { secret: string };
  const active = await app.request("POST", "/usuarios/dos-pasos/activar", { token: p.token, body: { code: codeAt(secret, stepAt(Date.now())) } });
  assert.equal(active.status, 200);
  return { ...p, secret, codes: active.json.codes as string[] };
}
const addPhone = ({ token, codes }: { token: string; codes?: string[] }, phone: Phone, password = PASSWORD, code = codes?.pop()) =>
  app.request("POST", "/usuarios/celulares/agregar", { token, body: { password, code, subscription: { endpoint: phone.endpoint, keys: phone.keys } }, headers: { "user-agent": "Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36" } });
async function withPhone() {
  const p = await person();
  const phone = newPhone();
  const added = await addPhone(p, phone);
  assert.equal(added.status, 200, added.text);
  pushes = [];
  return { ...p, phone };
}
const enter = (email: string, wait?: string, password = PASSWORD) =>
  app.request("POST", "/usuarios/login", { body: { email, password, wait }, headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36", "x-vercel-ip-city": "Santo%20Domingo" } });
const waiting = (r: Awaited<ReturnType<typeof enter>>) => (errorOf(r)?.data as { phone?: { wait: string; number: string } } | undefined)?.phone;
const status = async (wait: string) => (await app.request("POST", "/usuarios/entrada/estado", { body: { wait } })).json.status;
const respond = (body: object) => app.request("POST", "/usuarios/entrada/responder", { body });

/** Entra con la contraseña y devuelve lo que ven las dos pantallas. */
async function start(p: Awaited<ReturnType<typeof withPhone>>) {
  const first = await enter(p.email);
  assert.equal(first.status, 401);
  assert.ok(!first.headers.get("set-cookie"));
  const screen = waiting(first)!;
  const notice = openPush(p.phone, pushes.at(-1)!.body);
  return { ...screen, notice, approval: notice.approval! };
}

test("se entra al escribir en el celular el número de la pantalla", async () => {
  const p = await withPhone();
  const { wait, number, notice, approval } = await start(p);
  assert.match(notice.body, /Chrome en Windows · Santo Domingo/);
  assert.ok(!notice.body.includes(number), "El número solo se ve en la pantalla donde se entra");
  assert.match(pushes[0].headers.get("authorization")!, /^vapid t=/);
  assert.equal(pushes[0].headers.get("urgency"), "high");

  assert.equal(await status(wait), "pendiente");
  assert.equal((await enter(p.email, wait)).status, 401);
  assert.equal((await app.request("POST", "/usuarios/entrada/ver", { body: { approval } })).json.from, "Chrome en Windows · Santo Domingo");
  assert.equal((await respond({ approval, number })).status, 200);
  assert.equal(await status(wait), "aprobada");
  assert.equal((await enter(p.email, wait, "no-es-la-clave")).status, 401);
  assert.equal((await enter(p.email, wait)).status, 200);
  // Una aprobación abre una sola sesión
  assert.equal((await enter(p.email, wait)).status, 401);
});

test("una aprobación usada dos veces a la vez abre una sola sesión", async () => {
  const p = await withPhone();
  const { wait, number, approval } = await start(p);
  await respond({ approval, number });
  const results = await Promise.all([enter(p.email, wait), enter(p.email, wait), enter(p.email, wait)]);
  assert.equal(results.filter((r) => r.status === 200).length, 1);
});

test("hay una sola oportunidad de acertar el número, aunque se prueben todos a la vez", async () => {
  const p = await withPhone();
  const { wait, number, approval } = await start(p);
  const wrong = number === "10" ? "11" : "10";
  assert.equal((await respond({ approval, number: wrong })).status, 400);
  assert.equal((await respond({ approval, number })).status, 410);
  const { docs } = await app.payload.find({ collection: "bitacora", where: { summary: { like: "un número equivocado" } } });
  assert.equal(docs[0]?.userEmail, p.email);
  assert.equal(await status(wait), "rechazada");
  assert.equal((await enter(p.email, wait)).status, 401);

  const again = await start(p);
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => respond({ approval: again.approval, number: String(20 + i) })));
  assert.equal(results.filter((r) => r.status === 410).length, 11);
});

test("«No fui yo» cierra el paso y queda en la bitácora", async () => {
  const p = await withPhone();
  const { wait, number, approval } = await start(p);
  assert.equal((await respond({ approval, deny: true })).status, 200);
  assert.equal((await respond({ approval, number })).status, 410);
  assert.equal((await enter(p.email, wait)).status, 401);
  const { docs } = await app.payload.find({ collection: "bitacora", where: { summary: { like: "Rechazó desde el celular" } } });
  assert.equal(docs[0].userEmail, p.email);
});

test("la pantalla que espera no puede aprobarse a sí misma, ni valer para otra persona", async () => {
  const p = await withPhone();
  const other = await withPhone();
  const { wait, number } = await start(p);
  assert.equal((await respond({ approval: wait, number })).status, 410);
  const mine = await start(other);
  await respond({ approval: mine.approval, number: mine.number });
  assert.equal((await enter(p.email, mine.wait)).status, 401);
});

test("vencido el plazo no sirve", async () => {
  const p = await withPhone();
  const { wait, number, approval } = await start(p);
  await app.payload.update({ collection: "entradas-pendientes", where: { userId: { equals: p.doc.id } }, data: { expiresAt: new Date(Date.now() - 1000).toISOString() } });
  assert.equal(await status(wait), "vencida");
  assert.equal((await respond({ approval, number })).status, 410);
});

test("sin la contraseña no sale ningún aviso, y con ella hay un tope", async () => {
  const p = await withPhone();
  await enter(p.email, undefined, "no-es-la-clave");
  assert.equal(pushes.length, 0);
  for (let i = 0; i < 7; i++) await enter(p.email);
  assert.equal(pushes.length, 5);
  // Agotados los avisos, el código sigue abriendo
  await app.payload.db.updateOne({ collection: "usuarios", id: p.doc.id, data: { twoStepLastStep: 0 } });
  assert.equal((await app.login(p.email, codeAt(p.secret, stepAt(Date.now())))).status, 200);
});

test("si el celular ya no recibe avisos, se olvida y se pide el código", async () => {
  const p = await withPhone();
  answerWith = 410;
  const res = await enter(p.email);
  assert.equal(errorOf(res)?.data?.step, "code");
  assert.equal(waiting(res), undefined);
  assert.equal((await app.payload.count({ collection: "celulares", where: { userId: { equals: p.doc.id } } })).totalDocs, 0);
});

test("agregar un celular pide dos pasos, contraseña y un destino conocido", async () => {
  const plain = await app.user("sitio", "sindospasos@prueba.test");
  assert.equal((await addPhone(plain, newPhone())).status, 409);
  const p = await person();
  assert.equal((await addPhone(p, newPhone(), "no-es-la-clave")).status, 400);
  for (const service of ["https://127.0.0.1", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.malo.test/x", "https://fcm.googleapis.com:8443/x"]) {
    assert.equal((await addPhone(p, newPhone(service))).status, 400, service);
  }
  assert.equal(pushes.length, 0);
  assert.equal((await app.request("POST", "/usuarios/celulares/agregar", { body: {} })).status, 401);

  const phone = newPhone("https://web.push.apple.com");
  assert.equal((await addPhone(p, phone)).status, 200);
  assert.equal((await addPhone(p, phone)).status, 200);
  const { phones } = (await app.request("POST", "/usuarios/celulares/lista", { token: p.token, body: { endpoint: phone.endpoint } })).json as { phones: { id: number; here: boolean; label: string }[] };
  assert.equal(phones.length, 1);
  assert.deepEqual([phones[0].here, phones[0].label], [true, "Chrome en Android"]);
  const raw = await app.payload.findByID({ collection: "celulares", id: phones[0].id });
  assert.ok(!JSON.stringify(raw).includes(phone.endpoint), "La dirección de envío va cifrada");

  // Nadie quita el celular de otra persona
  const other = await person();
  assert.equal((await app.request("POST", "/usuarios/celulares/quitar", { token: other.token, body: { id: phones[0].id, password: PASSWORD } })).status, 404);
  assert.equal((await app.request("POST", "/usuarios/celulares/quitar", { token: p.token, body: { id: phones[0].id, password: PASSWORD } })).status, 200);
});

test("agregar un celular pide también el código: con la contraseña y el panel abierto no basta", async () => {
  const p = await person();
  assert.equal((await addPhone(p, newPhone(), PASSWORD, "")).status, 400);
  assert.equal((await addPhone(p, newPhone(), PASSWORD, "000000")).status, 400);
  const [code] = p.codes;
  assert.equal((await addPhone(p, newPhone(), PASSWORD, code)).status, 200);
  assert.equal((await addPhone(p, newPhone(), PASSWORD, code)).status, 400);
  assert.equal((await app.payload.count({ collection: "celulares", where: { userId: { equals: p.doc.id } } })).totalDocs, 1);
});

test("un celular que se quita ya no aprueba los avisos que tenía", async () => {
  const p = await withPhone();
  const { wait, number, approval } = await start(p);
  const [phone] = (await app.request("POST", "/usuarios/celulares/lista", { token: p.token, body: {} })).json.phones as { id: number }[];
  assert.equal((await app.request("POST", "/usuarios/celulares/quitar", { token: p.token, body: { id: phone.id, password: PASSWORD } })).status, 200);
  assert.equal((await respond({ approval, number })).status, 410);
  assert.equal((await enter(p.email, wait)).status, 401);
});

test("al quitar los dos pasos se olvidan los celulares", async () => {
  const p = await withPhone();
  await app.payload.db.updateOne({ collection: "usuarios", id: p.doc.id, data: { twoStepLastStep: 0 } });
  assert.equal((await app.request("POST", "/usuarios/dos-pasos/desactivar", { token: p.token, body: { code: codeAt(p.secret, stepAt(Date.now())) } })).status, 200);
  assert.equal((await app.payload.count({ collection: "celulares", where: { userId: { equals: p.doc.id } } })).totalDocs, 0);
  for (const slug of ["celulares", "entradas-pendientes"]) assert.equal((await app.request("GET", `/${slug}`, { token: p.token })).status, 403);
});
