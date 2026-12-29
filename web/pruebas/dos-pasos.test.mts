import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { codeAt, stepAt } from "../src/payload/twoStep/totp";
import { errorOf, PASSWORD, startPayload } from "./entorno.mjs";

type App = Awaited<ReturnType<typeof startPayload>>;
let app: App;
before(async () => {
  app = await startPayload("dospasos");
  await app.user("direccion");
});
after(() => app.stop());

const code = (secret: string, offset = 0) => codeAt(secret, stepAt(Date.now()) + offset);
/** Como si hubiera pasado el tiempo: los códigos ya usados vuelven a valer y no quedan intentos apuntados. */
const rest = async (id: number) => {
  await app.payload.db.updateOne({ collection: "usuarios", id, data: { twoStepLastStep: 0 } });
  await app.payload.delete({ collection: "intentos-codigo", where: { userId: { equals: id } } });
};

let count = 0;
async function protectedUser(role: "administracion" | "direccion" = "administracion") {
  const person = await app.user(role, `persona${++count}@prueba.test`);
  const { secret, qr } = (await app.request("POST", "/usuarios/dos-pasos/iniciar", { token: person.token, body: { password: PASSWORD } })).json as { secret: string; qr: string };
  assert.match(qr, /^data:image\/png;base64,/);
  const other = (await app.login(person.email)).json.token as string;
  const done = await app.request("POST", "/usuarios/dos-pasos/activar", { token: person.token, body: { code: code(secret) } });
  assert.equal(done.status, 200, done.text);
  return { ...person, secret, codes: done.json.codes as string[], other };
}
const works = async (token: string) => ((await app.request("GET", "/usuarios/me", { token })).json.user ? true : false);

test("al activarla se cierran las otras sesiones y no se filtran las claves", async () => {
  const p = await protectedUser();
  assert.equal(p.codes.length, 10);
  assert.ok(await works(p.token));
  assert.ok(!(await works(p.other)));
  const me = await app.request("GET", `/usuarios/${p.doc.id}`, { token: p.token });
  assert.equal(me.json.twoStepEnabled, true);
  for (const field of ["twoStepSecret", "twoStepRecovery", "twoStepPending", "twoStepLastStep"]) assert.ok(!(field in me.json), field);
  const raw = await app.payload.findByID({ collection: "usuarios", id: p.doc.id, showHiddenFields: true });
  assert.ok(!raw.twoStepSecret!.includes(p.secret));
  assert.ok(!JSON.stringify(raw.twoStepRecovery).includes(p.codes[0]));
});

test("no se activa con un código equivocado", async () => {
  const p = await app.user("administracion", "sinactivar@prueba.test");
  // Con la sesión abierta no basta: también hay que saber la contraseña
  for (const body of [undefined, { password: "no-es-la-clave" }]) assert.equal((await app.request("POST", "/usuarios/dos-pasos/iniciar", { token: p.token, body })).status, 400);
  assert.equal((await app.request("POST", "/usuarios/dos-pasos/iniciar", { token: p.token, body: { password: PASSWORD } })).status, 200);
  assert.equal((await app.request("POST", "/usuarios/dos-pasos/activar", { token: p.token, body: { code: "abc" } })).status, 400);
  assert.equal((await app.login(p.email)).status, 200);
  assert.equal((await app.request("POST", "/usuarios/dos-pasos/iniciar")).status, 401);
});

test("la entrada pide el código, y cada código sirve una vez", async () => {
  const p = await protectedUser();
  await rest(p.doc.id);
  const without = await app.login(p.email);
  assert.equal(without.status, 401);
  assert.equal(errorOf(without)?.data?.step, "code");
  assert.ok(!without.json.token && !without.headers.get("set-cookie"));

  const now = code(p.secret);
  assert.equal((await app.login(p.email, now)).status, 200);
  assert.equal((await app.login(p.email, now)).status, 401);

  assert.equal((await app.login(p.email, p.codes[0].toLowerCase())).status, 200);
  assert.equal((await app.login(p.email, p.codes[0])).status, 401);
  assert.equal((await app.login(p.email, p.codes[1])).status, 200);
});

test("sin la contraseña no se averigua si la cuenta tiene la verificación", async () => {
  const p = await protectedUser();
  const plain = await app.user("sitio", "sinverificacion@prueba.test");
  const a = await app.login(p.email, "000000", "mala");
  const b = await app.login(plain.email, "000000", "mala");
  assert.equal(a.status, b.status);
  assert.deepEqual(errorOf(a), errorOf(b));
});

test("muchos intentos a la vez no dan más oportunidades", async () => {
  const p = await protectedUser();
  await rest(p.doc.id);
  const wrong = String((Number(code(p.secret)) + 1) % 1e6).padStart(6, "0");
  const results = await Promise.all(Array.from({ length: 12 }, () => app.login(p.email, wrong)));
  assert.ok(results.every((r) => r.status !== 200));
  const locked = await app.login(p.email, code(p.secret));
  assert.equal(locked.status, 429);
  assert.match(errorOf(locked)!.message, /15 minutos/);
});

test("quien no sabe la contraseña no puede dejar fuera a nadie", async () => {
  const p = await protectedUser();
  await rest(p.doc.id);
  for (let i = 0; i < 8; i++) assert.equal((await app.login(p.email, "000000", "no-es-la-clave")).status, 401);
  assert.equal((await app.login(p.email, code(p.secret))).status, 200);
});

test("el mismo código enviado dos veces a la vez abre una sola sesión", async () => {
  const p = await protectedUser();
  for (const value of [() => code(p.secret), () => p.codes[5]]) {
    await rest(p.doc.id);
    const same = value();
    const results = await Promise.all([app.login(p.email, same), app.login(p.email, same), app.login(p.email, same)]);
    assert.equal(results.filter((r) => r.status === 200).length, 1);
  }
});

test("recuperar la contraseña no se salta el código", async () => {
  const p = await protectedUser();
  await rest(p.doc.id);
  const token = await app.payload.forgotPassword({ collection: "usuarios", data: { email: p.email }, disableEmail: true });
  const reset = await app.request("POST", "/usuarios/reset-password", { body: { token, password: "clave-nueva-456" } });
  assert.equal(reset.status, 403);
  assert.ok(!reset.json.token && !reset.headers.get("set-cookie"));
  assert.match(errorOf(reset)!.message, /ya cambió/);
  assert.ok(!(await works(p.token)));
  assert.equal((await app.login(p.email, code(p.secret))).status, 401);
  await rest(p.doc.id);
  assert.equal(errorOf(await app.login(p.email, undefined, "clave-nueva-456"))?.data?.step, "code");
  assert.equal((await app.login(p.email, code(p.secret), "clave-nueva-456")).status, 200);
});

test("sin dos pasos, recuperar la contraseña abre la sesión como siempre", async () => {
  const p = await app.user("sitio", "recupera@prueba.test");
  const token = await app.payload.forgotPassword({ collection: "usuarios", data: { email: p.email }, disableEmail: true });
  const reset = await app.request("POST", "/usuarios/reset-password", { body: { token, password: "clave-nueva-456" } });
  assert.equal(reset.status, 200);
  assert.ok(await works(reset.json.token as string));
});

test("desactivarla exige un código; Dirección la quita a otros solo con la suya activa", async () => {
  const p = await protectedUser();
  await rest(p.doc.id);
  assert.equal((await app.request("POST", "/usuarios/dos-pasos/desactivar", { token: p.token, body: { code: "000" } })).status, 400);
  assert.equal((await app.request("POST", "/usuarios/dos-pasos/desactivar", { token: p.token, body: { code: code(p.secret) } })).status, 200);
  assert.equal((await app.login(p.email)).status, 200);

  const lost = await protectedUser();
  const boss = (await app.login("direccion@prueba.test")).json.token as string;
  assert.equal((await app.request("POST", `/usuarios/${lost.doc.id}/dos-pasos/restablecer`, { token: boss })).status, 403);
  const director = await protectedUser("direccion");
  assert.equal((await app.request("POST", `/usuarios/${director.doc.id}/dos-pasos/restablecer`, { token: director.token })).status, 400);
  assert.equal((await app.request("POST", `/usuarios/${lost.doc.id}/dos-pasos/restablecer`, { token: director.token })).status, 400);
  assert.equal((await app.request("POST", `/usuarios/${lost.doc.id}/dos-pasos/restablecer`, { token: director.token, body: { password: PASSWORD } })).status, 200);
  assert.ok(!(await works(lost.token)));
  assert.equal((await app.login(lost.email, undefined, PASSWORD)).status, 200);
});
