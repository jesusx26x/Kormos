import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { errorOf, PASSWORD, startPayload } from "./entorno.mjs";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;

let app: App;
let jefa: Person, socia: Person, sitio: Person;
type Mail = { to: string; subject: string; html: string };
let mails: Mail[] = [];

before(async () => {
  app = await startPayload("acceso");
  jefa = await app.user("direccion", "jefa@prueba.test");
  socia = await app.user("direccion", "socia@prueba.test");
  sitio = await app.user("sitio", "sitio@prueba.test");
  await app.payload.db.updateOne({ collection: "usuarios", id: jefa.doc.id, data: { email: jefa.email, twoStepEnabled: true } });
  // Ningún correo sale de verdad: se guarda para leerlo aquí
  process.env.RESEND_API_KEY = "prueba";
  process.env.EMAIL_FROM = "sitio@prueba.test";
  const keep = async (mail: unknown) => void mails.push(mail as Mail);
  app.payload.sendEmail = keep;
  app.payload.email = { ...app.payload.email, defaultFromAddress: "sitio@prueba.test", defaultFromName: "Prueba", sendEmail: keep };
});
after(async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  await app.stop();
});

const update = (id: number, token: string, body: object) => app.request("PATCH", `/usuarios/${id}`, { token, body });
const from = (ip: string) => ({ headers: { "x-real-ip": ip } });
const loginFrom = (ip: string, email: string, password: string) => app.request("POST", "/usuarios/login", { ...from(ip), body: { email, password } });

describe("contraseñas", () => {
  test("las cortas, repetidas o fáciles de adivinar no se aceptan", async () => {
    const { passwordProblem } = await import("../src/payload/security/password");
    for (const bad of ["corta", "aaaaaaaaaaaa", "123456789012", "Password1234!", "Contraseña2027", "kormos-2027-kormos", "grupoarpad2027", "maria.perez2027"]) assert.ok(passwordProblem(bad, "maria.perez@prueba.test"), bad);
    for (const good of ["mesa lluvia tambor", "Un4-frase-bien-larga", PASSWORD]) assert.equal(passwordProblem(good, "maria.perez@prueba.test"), null, good);
    const res = await app.request("POST", "/usuarios", { token: jefa.token, body: { email: "corta@prueba.test", password: "corta", currentPassword: PASSWORD } });
    assert.equal(res.status, 400);
    assert.match(errorOf(res)!.message, /al menos 12/);
    const token = await app.payload.forgotPassword({ collection: "usuarios", data: { email: sitio.email }, disableEmail: true });
    assert.equal((await app.request("POST", "/usuarios/reset-password", { body: { token, password: "corta" } })).status, 400);
  });

  test("la comprobación entiende las que guardó Payload, también las de antes", async () => {
    const { passwordMatches } = await import("../src/payload/security/password");
    const { loadUser } = await import("../src/payload/twoStep/login");
    const saved = await loadUser(app.payload, sitio.doc.id);
    assert.ok(await passwordMatches(saved, PASSWORD));
    for (const wrong of ["otra", "", null, undefined, { $ne: "" }]) assert.ok(!(await passwordMatches(saved, wrong)));
    const crypto = await import("node:crypto");
    const old = { salt: "sal", hash: crypto.pbkdf2Sync(PASSWORD, "sal", 25_000, 512, "sha256").toString("hex") };
    assert.ok(await passwordMatches(old, PASSWORD));
    assert.ok(!(await passwordMatches(null, PASSWORD)));
  });
});

describe("una sesión abierta no basta para quedarse con una cuenta", () => {
  test("cambiar el correo o la contraseña pide la actual, y avisa por correo", async () => {
    mails = [];
    for (const change of [{ password: "mesa lluvia tambor" }, { email: "ladron@prueba.test" }]) {
      for (const currentPassword of [undefined, "no-es-la-clave"]) assert.equal((await update(sitio.doc.id, sitio.token, { ...change, currentPassword })).status, 400);
    }
    assert.equal(mails.length, 0);
    // El formulario manda la ficha entera: sin cambios de acceso no se pide nada
    assert.equal((await update(sitio.doc.id, sitio.token, { name: "Editora", email: sitio.email, role: "sitio" })).status, 200);
    const done = await update(sitio.doc.id, sitio.token, { email: "editora@prueba.test", password: "mesa lluvia tambor", currentPassword: PASSWORD });
    assert.equal(done.status, 200, done.text);
    assert.ok(!done.text.includes(PASSWORD));
    assert.deepEqual(mails.map((m) => m.to).sort(), ["editora@prueba.test", "editora@prueba.test", "sitio@prueba.test"]);
    sitio.email = "editora@prueba.test";
    assert.equal((await app.login(sitio.email, undefined, "mesa lluvia tambor")).status, 200);
  });

  test("Dirección sin dos pasos no crea, cambia ni borra a otros", async () => {
    const body = { currentPassword: PASSWORD };
    assert.equal((await app.request("POST", "/usuarios", { token: socia.token, body: { ...body, email: "x@prueba.test", password: "mesa lluvia tambor" } })).status, 403);
    assert.notEqual((await update(jefa.doc.id, socia.token, { ...body, password: "mesa lluvia tambor" })).status, 200);
    assert.equal((await app.request("DELETE", `/usuarios/${sitio.doc.id}`, { token: socia.token })).status, 403);
    // Tampoco varios a la vez, ni su propio rol
    await app.request("PATCH", "/usuarios?where[id][exists]=true", { token: socia.token, body: { ...body, role: "sitio" } });
    const { docs } = await app.payload.find({ collection: "usuarios", where: { role: { equals: "direccion" } } });
    assert.equal(docs.length, 2);
    assert.equal((await app.login(jefa.email)).status, 401, "la contraseña sigue igual y pide su código");
  });

  test("Dirección con dos pasos sí, con su propia contraseña", async () => {
    const change = { role: "personal" };
    assert.equal((await update(sitio.doc.id, jefa.token, change)).status, 400);
    assert.equal((await update(sitio.doc.id, jefa.token, { ...change, currentPassword: PASSWORD })).status, 200);
    assert.equal((await app.request("PATCH", `/usuarios?where[id][equals]=${sitio.doc.id}`, { token: jefa.token, body: { role: "sitio" } })).status, 400);
  });
});

describe("límites de intentos", () => {
  test("un origen que falla mucho se frena; los demás siguen entrando", async () => {
    const victim = await app.user("personal", "victima@prueba.test");
    const tries = await Promise.all(Array.from({ length: 14 }, () => loginFrom("203.0.113.7", victim.email, "no-es-la-clave")));
    assert.equal(tries.filter((r) => r.status === 401).length, 8);
    assert.equal(tries.filter((r) => r.status === 429).length, 6);
    assert.equal((await loginFrom("203.0.113.7", victim.email, PASSWORD)).status, 429);
    assert.equal((await loginFrom("198.51.100.4", victim.email, PASSWORD)).status, 200);
  });

  test("entrar bien no gasta intentos", async () => {
    const person = await app.user("personal", "frecuente@prueba.test");
    for (let i = 0; i < 10; i++) assert.equal((await loginFrom("198.51.100.9", person.email, PASSWORD)).status, 200);
  });

  test("no se guarda a quién ni desde dónde, y lo vencido se borra", async () => {
    const { takeAttempt } = await import("../src/payload/security/limits");
    const rows = JSON.stringify((await app.payload.find({ collection: "limites", pagination: false })).docs);
    assert.ok(rows.length > 2 && !rows.includes("203.0.113") && !rows.includes("prueba.test"));
    await takeAttempt(app.payload, "entrada-ip", "x", Date.now() + 40 * 86_400_000);
    assert.equal((await app.payload.count({ collection: "limites" })).totalDocs, 1);
  });

  test("recuperar la contraseña: enlace completo, y pocas peticiones por origen", async () => {
    mails = [];
    assert.equal((await app.request("POST", "/usuarios/forgot-password", { ...from("192.0.2.1"), body: { email: socia.email } })).status, 200);
    assert.equal(mails.length, 1);
    assert.match(mails[0].html, /href="https?:\/\/[^/"]+\/admin\/reset\/[0-9a-f]{40}"/);
    // Repetirla no llena el buzón, y responde igual exista o no la cuenta
    for (const email of [socia.email, "nadie@prueba.test"]) assert.equal((await app.request("POST", "/usuarios/forgot-password", { ...from("192.0.2.1"), body: { email } })).status, 200);
    assert.equal(mails.length, 1);
    let last = 0;
    for (let i = 0; i < 4; i++) last = (await app.request("POST", "/usuarios/forgot-password", { ...from("192.0.2.1"), body: { email: socia.email } })).status;
    assert.equal(last, 429);
  });
});

test("la sesión no sirve desde otra página web", async () => {
  const me = async (headers: Record<string, string>) => Boolean((await app.request("GET", "/usuarios/me", { headers: { Cookie: `payload-token=${socia.token}`, ...headers } })).json.user);
  assert.equal(await me({ Origin: "http://localhost:3000" }), true);
  assert.equal(await me({ "Sec-Fetch-Site": "same-origin" }), true);
  assert.equal(await me({ Origin: "https://otra-pagina.example" }), false);
  assert.equal(await me({ "Sec-Fetch-Site": "cross-site" }), false);
});

test("un precio oculto no sale por la API ni se puede averiguar buscando", async () => {
  const context = { disableRevalidate: true };
  const base = { includes: ["x"], scale: "x", published: true, priceAmount: 777, priceTo: 888 };
  const hidden = await app.payload.create({ collection: "paquetes", data: { ...base, name: "Oculto", showPrice: false }, context });
  const shown = await app.payload.create({ collection: "paquetes", data: { ...base, name: "Visible", showPrice: true }, context });
  const read = async (id: number, token?: string) => (await app.request("GET", `/paquetes/${id}`, { token })).json;
  assert.equal((await read(hidden.id)).priceAmount, undefined);
  assert.equal((await read(hidden.id)).priceTo, undefined);
  assert.equal((await read(shown.id)).priceAmount, 777);
  assert.equal((await read(hidden.id, jefa.token)).priceAmount, 777);
  assert.notEqual((await app.request("GET", "/paquetes?where[priceAmount][equals]=777")).status, 200);
});

describe("suscripciones", () => {
  test("el formulario no sirve para llenarle el correo a otra persona", async () => {
    const { subscribeAddress } = await import("../src/payload/subscriptions");
    mails = [];
    await Promise.all(["ana@gmail.com", "ana@gmail.com", "a.na@gmail.com", "ana+1@gmail.com", "ana+2@googlemail.com"].map((email) => subscribeAddress(app.payload, email, "kormos", null)));
    assert.equal(mails.length, 1);
    assert.equal((await app.payload.count({ collection: "suscriptores" })).totalDocs, 1);
  });

  test("queda cuándo aceptó y qué versión de los textos", async () => {
    const { subscribeAddress } = await import("../src/payload/subscriptions");
    const { LEGAL_VERSION } = await import("../src/lib/legal");
    await subscribeAddress(app.payload, "acepta@prueba.test", "kormos", null, true);
    const [sub] = (await app.payload.find({ collection: "suscriptores", where: { email: { equals: "acepta@prueba.test" } } })).docs;
    assert.ok(Date.now() - Date.parse(sub.acceptedAt!) < 60_000);
    assert.equal(sub.acceptedVersion, LEGAL_VERSION);
    assert.equal(sub.acceptedPromoTerms, true);
  });

  test("si el correo no sale, se dice y se puede volver a intentar enseguida", async () => {
    const { subscribeAddress } = await import("../src/payload/subscriptions");
    const works = app.payload.sendEmail;
    app.payload.sendEmail = async () => {
      throw new Error("sin servicio");
    };
    try {
      assert.equal(await subscribeAddress(app.payload, "falla@prueba.test", "kormos", null), "sin-correo");
    } finally {
      app.payload.sendEmail = works;
    }
    mails = [];
    assert.equal(await subscribeAddress(app.payload, "falla@prueba.test", "kormos", null), "ok");
    assert.equal(mails.length, 1);
  });

  test("los correos con novedades dicen que son publicidad, quién escribe y cómo darse de baja", async () => {
    const { noticeEmail, couponEmail } = await import("../src/payload/emails");
    const sender = { responsible: "Empresa de Prueba", address: "Calle de Prueba 1", email: null };
    const notice = noticeEmail({ kicker: "Pieza nueva", brand: "Kormós", title: "Mesa", summary: "", url: "/kormos", image: null }, "clave-1", sender);
    const coupon = couponEmail({ number: 1, slots: 10, percent: 15, code: "ABC123", email: "ana@prueba.test", token: "clave-1" }, sender);
    for (const mail of [notice, coupon]) {
      assert.match(mail.subject, /\(publicidad\)$/);
      for (const body of [mail.html, mail.text]) {
        assert.match(body, /Empresa de Prueba · Calle de Prueba 1/);
        assert.match(body, /\/baja\?t=clave-1/);
      }
      assert.match(mail.headers["List-Unsubscribe"], /^<https?:\/\/[^>]+\/api\/suscriptores\/baja\?t=clave-1>$/);
    }
  });

  test("el botón de baja de Gmail da de baja sin iniciar sesión, y solo a quien es", async () => {
    const add = (email: string) => app.payload.create({ collection: "suscriptores", data: { email, status: "activo" } });
    const [gone, stays] = [await add("sevan@prueba.test"), await add("sequeda@prueba.test")];
    const status = async (id: number) => (await app.payload.findByID({ collection: "suscriptores", id })).status;
    for (const query of ["", "?t=", "?t=inventada"]) assert.equal((await app.request("POST", `/suscriptores/baja${query}`)).status, 200);
    assert.equal(await status(gone.id), "activo");
    assert.equal((await app.request("POST", `/suscriptores/baja?t=${gone.token}`)).status, 200);
    assert.equal(await status(gone.id), "baja");
    assert.equal(await status(stays.id), "activo");
  });

  test("el cupón es para quien aceptó sus condiciones, y quien ya recibe novedades puede pedirlo", async () => {
    const { subscribeAddress, wantsCoupon } = await import("../src/payload/subscriptions");
    const promo = { percent: 15, slots: 10 };
    // De antes de que hubiera casillas: el correo ya le había ofrecido el cupón
    assert.equal(wantsCoupon({}), true);
    assert.equal(wantsCoupon({ acceptedAt: "2027-01-01T00:00:00.000Z", acceptedPromoTerms: false }), false);
    assert.equal(wantsCoupon({ acceptedAt: "2027-01-01T00:00:00.000Z", acceptedPromoTerms: true }), true);

    const sub = await app.payload.create({ collection: "suscriptores", data: { email: "sincupon@prueba.test", status: "activo", acceptedAt: "2027-01-01T00:00:00.000Z" } });
    mails = [];
    await subscribeAddress(app.payload, sub.email, "arpad", null);
    assert.equal(mails.length, 0);
    await subscribeAddress(app.payload, sub.email, "kormos", promo, true);
    assert.equal(mails.length, 1);
    const after = await app.payload.findByID({ collection: "suscriptores", id: sub.id });
    assert.deepEqual([after.status, wantsCoupon(after)], ["activo", true]);
  });

  test("hay un tope diario para todos", async () => {
    const { subscribeAddress } = await import("../src/payload/subscriptions");
    mails = [];
    const results: string[] = [];
    for (let i = 0; i < 64; i++) results.push(await subscribeAddress(app.payload, `persona${i}@prueba.test`, undefined, null));
    assert.ok(mails.length <= 60 && mails.length > 50);
    assert.equal(results.at(-1), "lleno");
  });

  test("quien se dio de baja sigue de baja hasta confirmar otra vez", async () => {
    const { canConfirm } = await import("../src/payload/subscriptions");
    const early = "2027-01-01T00:00:00.000Z";
    const late = "2027-02-01T00:00:00.000Z";
    assert.equal(canConfirm({ status: "pendiente" }), true);
    assert.equal(canConfirm({ status: "baja", unsubscribedAt: late, confirmationSentAt: early }), false);
    assert.equal(canConfirm({ status: "baja", unsubscribedAt: late }), false);
    assert.equal(canConfirm({ status: "baja", unsubscribedAt: early, confirmationSentAt: late }), true);
  });

  test("cupones: uno por buzón, sin pasar del cupo, y un número libre se vuelve a dar", async () => {
    const { assignCoupon } = await import("../src/payload/subscriptions");
    const add = (email: string) => app.payload.create({ collection: "suscriptores", data: { email, status: "activo" } });
    const people = [];
    for (let i = 0; i < 6; i++) people.push(await add(`cupon${i}@prueba.test`));
    const given = (await Promise.all(people.map((p) => assignCoupon(app.payload, p, 4)))).filter(Boolean);
    assert.deepEqual(given.map((g) => g!.couponNumber).sort(), [1, 2, 3, 4]);
    const second = given.find((g) => g!.couponNumber === 2)!;
    assert.equal(await assignCoupon(app.payload, await add(second.email.replace("@", "+otra@")), 10), null);
    await app.payload.delete({ collection: "suscriptores", id: second.id });
    assert.equal((await assignCoupon(app.payload, await add("nueva@prueba.test"), 4))?.couponNumber, 2);
  });

  test("la lista baja como Excel, donde una dirección no se ejecuta como fórmula", async () => {
    const res = await app.request("GET", "/suscriptores/exportar", { token: jefa.token });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-disposition")!, /suscriptores\.xlsx/);
    assert.match(res.headers.get("cache-control")!, /no-store/);
    assert.ok(res.text.startsWith("PK"));
  });
});
