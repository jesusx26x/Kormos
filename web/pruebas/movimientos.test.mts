import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { errorOf, startPayload } from "./entorno.mjs";
import { today } from "../src/payload/finance/days.js";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;

let app: App;
let queries: typeof import("../src/payload/finance/queries.js");
let a: Person, b: Person, admin: Person, staff: Person;
let kormos: number, arpad: number, aracena: number, bank: number, other: number, dollars: number, materials: number, deposit: number, project: number;
const uploaded: string[] = [];
const DAY = today();

before(async () => {
  app = await startPayload("movimientos");
  queries = await import("../src/payload/finance/queries.js");
  a = await app.user("direccion", "a@prueba.test");
  b = await app.user("direccion", "b@prueba.test");
  admin = await app.user("administracion");
  staff = await app.user("personal");
  for (const p of [a, b, admin]) await app.payload.db.updateOne({ collection: "usuarios", id: p.doc.id, data: { email: p.email, twoStepEnabled: true }, req: undefined });
  const companies = (await app.payload.find({ collection: "empresas" })).docs;
  [kormos, arpad, aracena] = ["kormos", "arpad", "aracena"].map((brand) => companies.find((c) => c.brand === brand)!.id);
  const categories = (await app.payload.find({ collection: "categorias-finanzas", limit: 50 })).docs;
  materials = categories.find((c) => c.name === "Materiales")!.id;
  deposit = categories.find((c) => c.name === "Anticipo")!.id;
  const make = async (url: string, body: object) => ((await app.request("POST", url, { token: a.token, body })).json.doc as { id: number }).id;
  bank = await make("/cuentas", { name: "Banco", type: "banco", currency: "DOP" });
  other = await make("/cuentas", { name: "Caja chica", type: "efectivo", currency: "DOP" });
  dollars = await make("/cuentas", { name: "Dólares", type: "banco", currency: "USD" });
  project = await make("/proyectos-clientes", { name: "Cocina", company: kormos, status: "en-curso" });
});
after(async () => {
  for (const file of uploaded) fs.rmSync(path.join(process.cwd(), "uploads/documentos", file), { force: true });
  await app.stop();
});

const expense = (extra: object = {}) => ({ kind: "gasto", date: DAY, amount: 100000, concept: "Madera", account: bank, company: kormos, category: materials, splits: [{ company: kormos, project: null, amount: 100000 }], clientKey: crypto.randomUUID(), ...extra });
const income = (extra: object = {}) => ({ ...expense({ kind: "ingreso", concept: "Anticipo de cocina", category: deposit }), ...extra });
const register = (person: Person, body: object) => app.request("POST", "/movimientos/registrar", { token: person.token, body });
const ok = async (person: Person, body: object) => {
  const r = await register(person, body);
  assert.equal(r.status, 201, r.text);
  return r.json as unknown as { id: number; state: string };
};
const act = (person: Person, id: number, action: string, body: object = {}) => app.request("POST", `/movimientos/${id}/${action}`, { token: person.token, body });
const read = (id: number) => app.payload.findByID({ collection: "movimientos", id, depth: 0 });
const lines = async (id: number) => (await app.payload.find({ collection: "libro", where: { movement: { equals: id } }, depth: 0, pagination: false })).docs;
const balance = async (account: number, company?: number) => (await queries.accountBalances(app.payload, company)).find((x) => x.account === account)?.native ?? 0;
const counts = async () => ({ m: (await app.payload.count({ collection: "movimientos" })).totalDocs, l: (await app.payload.count({ collection: "libro" })).totalDocs });

describe("registrar", () => {
  test("ingreso y gasto mueven la caja y la ganancia una sola vez", async () => {
    const before = await balance(bank);
    const t0 = await queries.totals(app.payload, { company: kormos });
    await ok(a, income({ amount: 500000, splits: [{ company: kormos, project, amount: 500000 }], client: "Ana Pérez" }));
    await ok(a, expense({ splits: [{ company: kormos, project, amount: 100000 }] }));
    assert.equal(await balance(bank), before + 400000);
    const t1 = await queries.totals(app.payload, { company: kormos, from: `${DAY.slice(0, 7)}-01`, to: DAY });
    assert.deepEqual([t1.income - t0.income, t1.expense - t0.expense, t1.result - t0.result], [500000, 100000, 400000]);
    const p = (await queries.projectTotals(app.payload)).get(project)!;
    assert.deepEqual(p, { income: 500000, expense: 100000 });
  });

  test("un doble toque en Guardar no crea dos", async () => {
    const before = await counts();
    const body = expense();
    const results = await Promise.all([register(a, body), register(a, body), register(a, body)]);
    assert.deepEqual(new Set(results.map((r) => r.status)), new Set([201]), results.map((r) => r.text).join());
    assert.equal(new Set(results.map((r) => r.json.id)).size, 1);
    assert.equal((await register(a, body)).json.id, results[0].json.id);
    assert.equal((await counts()).m, before.m + 1);
  });

  test("si algo falla a la mitad no queda nada", async () => {
    const before = await counts();
    const suppliers = (await app.payload.count({ collection: "proveedores" })).totalDocs;
    const log = (await app.payload.count({ collection: "bitacora" })).totalDocs;
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    // La tercera línea del libro falla: el movimiento y las dos primeras ya se habían escrito
    await db.query(`CREATE FUNCTION corte() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.key LIKE '%:2' THEN RAISE EXCEPTION 'corte'; END IF; RETURN NEW; END $$; CREATE TRIGGER corte BEFORE INSERT ON libro FOR EACH ROW EXECUTE FUNCTION corte();`);
    const r = await register(a, expense({ supplier: "Proveedor fantasma", splits: [{ company: kormos, project: null, amount: 50000 }, { company: arpad, project: null, amount: 50000 }] }));
    await db.query("DROP TRIGGER corte ON libro; DROP FUNCTION corte();");
    await db.end();
    assert.equal(r.status, 500);
    assert.deepEqual(await counts(), before);
    assert.equal((await app.payload.count({ collection: "proveedores" })).totalDocs, suppliers);
    assert.equal((await app.payload.count({ collection: "bitacora" })).totalDocs, log);
  });

  test("un gasto repartido entre las tres empresas deja la deuda y no se duplica", async () => {
    const t0 = await queries.totals(app.payload, {});
    const before = await balance(bank, arpad);
    await ok(b, expense({ amount: 10000, splits: [{ company: kormos, project: null, amount: 3334 }, { company: arpad, project: null, amount: 3333 }, { company: aracena, project: null, amount: 3333 }] }));
    assert.equal((await queries.totals(app.payload, {})).expense - t0.expense, 10000);
    assert.equal(await balance(bank, arpad), before);
    const debts = await queries.companyDebts(app.payload);
    assert.deepEqual(debts.sort((x, y) => x.debtor - y.debtor), [{ creditor: kormos, debtor: arpad, amount: 3333 }, { creditor: kormos, debtor: aracena, amount: 3333 }].sort((x, y) => x.debtor - y.debtor));
    // Arpad salda su parte: la deuda desaparece y no cuenta como gasto otra vez
    await ok(b, { kind: "entre-empresas", date: DAY, amount: 3333, account: bank, toAccount: bank, company: arpad, toCompany: kormos, clientKey: crypto.randomUUID() });
    assert.equal((await queries.companyDebts(app.payload, arpad)).length, 0);
    assert.equal((await queries.totals(app.payload, {})).expense - t0.expense, 10000);
  });

  test("aportes, retiros y transferencias no son ingreso ni gasto", async () => {
    const t0 = await queries.totals(app.payload, {});
    const total = async () => (await balance(bank)) + (await balance(other));
    const money = await total();
    await ok(a, { kind: "aporte", date: DAY, amount: 70000, account: bank, company: aracena, partner: b.doc.id, clientKey: crypto.randomUUID() });
    await ok(a, { kind: "retiro", date: DAY, amount: 20000, account: bank, company: aracena, partner: b.doc.id, clientKey: crypto.randomUUID() });
    await ok(a, { kind: "transferencia", date: DAY, amount: 5000, account: bank, toAccount: other, company: kormos, clientKey: crypto.randomUUID() });
    const t1 = await queries.totals(app.payload, {});
    assert.deepEqual([t1.income, t1.expense, t1.contributed - t0.contributed, t1.withdrawn - t0.withdrawn], [t0.income, t0.expense, 70000, 20000]);
    assert.equal(await total(), money + 50000);
    assert.equal((await register(a, { kind: "aporte", date: DAY, amount: 1, account: bank, company: kormos, partner: staff.doc.id, clientKey: crypto.randomUUID() })).status, 400);
  });

  test("en dólares guarda su tasa y suma en pesos", async () => {
    assert.match(errorOf(await register(a, expense({ account: dollars })))!.message, /tasa/);
    const { id } = await ok(a, expense({ account: dollars, rate: 58.25, amount: 10000, splits: [{ company: kormos, project: null, amount: 10000 }] }));
    assert.equal(await balance(dollars), -10000);
    assert.equal((await lines(id)).find((l) => l.book === "resultado")!.amount, 582500);
    await ok(a, { kind: "transferencia", date: DAY, amount: 590000, toAmount: 10000, account: bank, toAccount: dollars, company: kormos, clientKey: crypto.randomUUID() });
    assert.equal(await balance(dollars), 0);
  });

  test("rechaza lo que no cuadra o no existe", async () => {
    const before = await counts();
    const tomorrow = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    const bad: [object, RegExp][] = [
      [{ amount: 0 }, /mayor que cero/],
      [{ amount: 10.5 }, /mayor que cero/],
      [{ amount: "100" }, /mayor que cero/],
      [{ concept: "  " }, /para qué/],
      [{ date: tomorrow }, /futura/],
      [{ date: "2025-12-31" }, /empieza/],
      [{ date: "2027-02-30" }, /fecha/],
      [{ splits: [] }, /empresa/],
      [{ splits: [{ company: kormos, amount: 99999 }] }, /suma/],
      [{ splits: [{ company: arpad, project, amount: 100000 }] }, /no es de la empresa/],
      [{ category: deposit }, /no es de gastos/],
      [{ account: 9999 }, /cuenta/],
      [{ tax: 100000 }, /ITBIS/],
      [{ documents: [9999] }, /archivos/],
      [{ kind: "ajuste" }, /qué se registra/],
      [{ clientKey: "x" }, /Recarga/],
      [{ kind: "transferencia", toAccount: bank }, /cuentas distintas/],
      [{ kind: "entre-empresas", toAccount: other, toCompany: kormos }, /empresas distintas/],
    ];
    for (const [extra, message] of bad) {
      const r = await register(a, expense(extra));
      assert.equal(r.status, 400, JSON.stringify(extra));
      assert.match(errorOf(r)!.message, message);
    }
    assert.deepEqual(await counts(), before);
  });

  test("en producción no acepta fechas antes del 1 de enero de 2027", async () => {
    process.env.VERCEL_ENV = "production";
    const r = await register(a, expense({ date: "2026-12-31" }));
    delete process.env.VERCEL_ENV;
    assert.equal(r.status, 400);
  });

  test("proveedores: el mismo nombre no crea dos fichas", async () => {
    await ok(a, expense({ supplier: "Ferretería Sol" }));
    await ok(a, expense({ supplier: "  ferretería   SOL " }));
    assert.equal((await app.payload.count({ collection: "proveedores", where: { name: { like: "sol" } } })).totalDocs, 1);
  });
});

describe("aprobar, corregir y anular", () => {
  test("cualquiera de los dos aprueba, también lo suyo, y queda quién, cuándo y por qué", async () => {
    const own = await ok(a, expense({ approve: true }));
    assert.equal(own.state, "aprobado");
    const pending = await ok(a, expense());
    assert.equal(pending.state, "por-aprobar");
    assert.equal((await act(b, pending.id, "aprobar", { note: "Revisado con el recibo" })).status, 200);
    const doc = await read(pending.id);
    assert.deepEqual([doc.state, doc.registeredByName, doc.approvedByName, doc.approvalNote], ["aprobado", "direccion", "direccion", "Revisado con el recibo"]);
    assert.ok(doc.approvedAt);
    assert.equal((await act(a, pending.id, "aprobar")).status, 409);
    const log = await app.payload.find({ collection: "bitacora", where: { action: { equals: "aprobar" }, docId: { equals: String(pending.id) } } });
    assert.equal(log.docs[0].userEmail, b.email);
  });

  test("anular deja todo como antes y no se puede repetir", async () => {
    const before = await balance(bank);
    const t0 = await queries.totals(app.payload, {});
    const { id } = await ok(a, expense({ splits: [{ company: kormos, project: null, amount: 40000 }, { company: arpad, project: null, amount: 60000 }] }));
    assert.equal((await act(a, id, "anular")).status, 400);
    const results = await Promise.all([act(a, id, "anular", { reason: "Repetido" }), act(b, id, "anular", { reason: "Repetido" })]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await balance(bank), before);
    assert.deepEqual(await queries.totals(app.payload, {}), t0);
    assert.equal((await lines(id)).length, 10);
    assert.equal((await read(id)).voidReason, "Repetido");
    assert.equal((await act(a, id, "aprobar")).status, 409);
  });

  test("corregir enlaza el original con el nuevo, y solo cuenta el nuevo", async () => {
    const before = await balance(bank);
    const { id } = await ok(a, expense({ approve: true }));
    const body = expense({ amount: 25000, splits: [{ company: kormos, project, amount: 25000 }], reason: "Monto mal escrito" });
    const r = await act(b, id, "corregir", body);
    assert.equal(r.status, 201, r.text);
    assert.equal((await act(b, id, "corregir", body)).json.id, r.json.id);
    assert.equal(await balance(bank), before - 25000);
    const [old, fresh] = [await read(id), await read(r.json.id as number)];
    assert.deepEqual([old.state, old.replacedBy, fresh.replaces, fresh.state], ["anulado", fresh.id, old.id, "por-aprobar"]);
    // Si la corrección no es válida, el original sigue vigente
    const next = await ok(a, expense());
    assert.equal((await act(a, next.id, "corregir", expense({ amount: 0, reason: "Prueba" }))).status, 400);
    assert.equal((await read(next.id)).state, "por-aprobar");
  });

  test("la base impide cambiar o borrar, aunque se entre sin el panel", async () => {
    const { id } = await ok(a, expense());
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    for (const q of [`DELETE FROM movimientos WHERE id=${id}`, `UPDATE movimientos SET amount=1 WHERE id=${id}`, "TRUNCATE movimientos CASCADE", "DELETE FROM libro", "UPDATE libro SET amount=0", "TRUNCATE libro"]) await assert.rejects(db.query(q), q);
    await db.end();
  });
});

describe("recibos", () => {
  const upload = async (person: Person, label: string) => {
    const content = `%PDF-1.4\n% ${label}\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\nstartxref\n0\n%%EOF`;
    const form = new FormData();
    form.set("file", new File([content], "recibo.pdf", { type: "application/pdf" }));
    const r = await app.request("POST", "/documentos", { token: person.token, body: form });
    assert.equal(r.status, 201, r.text);
    const doc = r.json.doc as { id: number; filename: string };
    uploaded.push(doc.filename);
    return doc.id;
  };

  test("avisa si el mismo recibo ya está registrado", async () => {
    const pdf = "recibo uno";
    const first = await ok(a, expense({ documents: [await upload(a, pdf)] }));
    assert.equal((await read(first.id)).hasDocument, true);
    const again = expense({ documents: [await upload(b, pdf)] });
    const r = await register(b, again);
    assert.equal(r.status, 409);
    assert.match(errorOf(r)!.message, /ya está registrado en «Madera»/);
    const kept = await ok(b, { ...again, allowRepeated: true });
    // Ya se aceptó: al corregir no se vuelve a preguntar por el mismo recibo
    assert.equal((await act(b, kept.id, "corregir", { ...again, clientKey: crypto.randomUUID(), concept: "Madera corregida", reason: "Nombre equivocado" })).status, 201);
  });

  test("se puede agregar después, sin quitar el que tenía", async () => {
    const { id } = await ok(a, expense());
    for (const n of [1, 2]) assert.equal((await act(b, id, "adjuntar", { documents: [await upload(b, `extra ${n}`)] })).status, 200);
    assert.equal((await read(id)).documents!.length, 2);
  });

  test("el personal solo usa los que subió, y no ve nada más", async () => {
    const foreign = await upload(a, "ajeno");
    assert.equal((await register(staff, expense({ documents: [foreign] }))).status, 400);
    const own = await ok(staff, expense({ documents: [await upload(staff, "mio")], approve: false }));
    assert.equal(own.state, "por-aprobar");
    assert.equal((await register(staff, expense({ approve: true }))).status, 403);
    // Escoge un proyecto, pero no los crea
    const invented = [{ company: kormos, projectName: "Proyecto del personal", amount: 100000 }];
    assert.equal((await register(staff, expense({ splits: invented }))).status, 403);
    await ok(a, expense({ splits: invented }));
    assert.equal((await app.payload.count({ collection: "proyectos-clientes", where: { name: { equals: "Proyecto del personal" }, company: { equals: kormos } } })).totalDocs, 1);
    assert.equal((await register(staff, income())).status, 403);
    for (const slug of ["movimientos", "libro", "cuentas", "clientes", "proveedores", "empresas", "proyectos-clientes", "categorias-finanzas"]) assert.equal((await app.request("GET", `/${slug}`, { token: staff.token })).status, 403, slug);
    for (const action of ["aprobar", "anular", "corregir", "adjuntar"]) assert.equal((await act(staff, own.id, action, { reason: "Porque sí" })).status, 403, action);
  });
});

describe("permisos", () => {
  test("administración registra, pero no aprueba", async () => {
    const { id } = await ok(admin, expense());
    assert.equal((await act(admin, id, "aprobar")).status, 403);
    assert.equal((await register(admin, expense({ approve: true }))).status, 403);
  });
  test("sin sesión, sin verificación en dos pasos o con otro rol, nada", async () => {
    const editor = await app.user("sitio");
    const unverified = await app.user("direccion", "sin-pasos@prueba.test");
    assert.equal((await app.request("POST", "/movimientos/registrar", { body: expense() })).status, 401);
    for (const p of [editor, unverified]) {
      assert.equal((await register(p, expense())).status, 403);
      assert.equal((await app.request("GET", "/movimientos", { token: p.token })).status, 403);
      assert.equal((await app.request("GET", "/libro", { token: p.token })).status, 403);
    }
  });
  test("nadie escribe directo ni borra por la API", async () => {
    const { id } = await ok(a, expense());
    for (const [method, url] of [["POST", "/movimientos"], ["PATCH", `/movimientos/${id}`], ["DELETE", `/movimientos/${id}`], ["POST", "/libro"], ["PATCH", "/libro/1"], ["DELETE", "/libro/1"], ["DELETE", `/cuentas/${bank}`], ["DELETE", `/clientes/1`]]) {
      assert.equal((await app.request(method, url, { token: a.token, body: { amount: 1 } })).status, 403, `${method} ${url}`);
    }
  });
  test("una cuenta con movimientos no cambia de moneda", async () => {
    const r = await app.request("PATCH", `/cuentas/${bank}`, { token: a.token, body: { currency: "USD" } });
    assert.equal(r.status, 400);
    const fine = await app.request("PATCH", `/cuentas/${bank}`, { token: a.token, body: { notes: "x" } });
    assert.equal(fine.status, 200);
    assert.equal(fine.json.message, "Guardado.");
  });
});

test("al final, el libro entero cuadra en cada empresa", async () => {
  const db = new pg.Client({ connectionString: app.url });
  await db.connect();
  const { rows } = await db.query("SELECT company_id, sum(amount)::float8 AS total FROM libro GROUP BY 1");
  const orphan = await db.query("SELECT count(*)::int AS n FROM movimientos m WHERE NOT EXISTS (SELECT 1 FROM libro l WHERE l.movement_id = m.id)");
  await db.end();
  assert.ok(rows.length === 3 && rows.every((r) => r.total === 0), JSON.stringify(rows));
  assert.equal(orphan.rows[0].n, 0);
});
