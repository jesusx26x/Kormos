import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { errorOf, startPayload } from "./entorno.mjs";
import { addDays, today } from "../src/payload/finance/days.js";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;

let app: App;
let queries: typeof import("../src/payload/finance/queries.js");
let projects: typeof import("../src/payload/finance/projects.js");
let report: typeof import("../src/payload/finance/report.js");
let a: Person, b: Person, admin: Person, staff: Person;
let kormos: number, arpad: number, bank: number, dollars: number, materials: number, labor: number, advance: number;
const uploaded: string[] = [];
const DAY = today();

before(async () => {
  app = await startPayload("por_pagar");
  [queries, projects, report] = await Promise.all([import("../src/payload/finance/queries.js"), import("../src/payload/finance/projects.js"), import("../src/payload/finance/report.js")]);
  a = await app.user("direccion", "a@prueba.test");
  b = await app.user("direccion", "b@prueba.test");
  admin = await app.user("administracion");
  staff = await app.user("personal");
  for (const p of [a, b, admin]) await app.payload.db.updateOne({ collection: "usuarios", id: p.doc.id, data: { email: p.email, twoStepEnabled: true }, req: undefined });
  const companies = (await app.payload.find({ collection: "empresas" })).docs;
  [kormos, arpad] = ["kormos", "arpad"].map((brand) => companies.find((c) => c.brand === brand)!.id);
  const categories = (await app.payload.find({ collection: "categorias-finanzas", limit: 50 })).docs;
  materials = categories.find((c) => c.name === "Materiales")!.id;
  labor = categories.find((c) => c.type === "gasto" && c.name !== "Materiales")!.id;
  advance = categories.find((c) => c.name === "Anticipo")!.id;
  bank = await make("/cuentas", { name: "Banco", type: "banco", currency: "DOP" });
  dollars = await make("/cuentas", { name: "Dólares", type: "banco", currency: "USD" });
});
after(async () => {
  for (const file of uploaded) fs.rmSync(path.join(process.cwd(), "uploads/documentos", file), { force: true });
  await app.stop();
});

const make = async (url: string, body: object) => {
  const r = await app.request("POST", url, { token: a.token, body });
  assert.equal(r.status, 201, r.text);
  return (r.json.doc as { id: number }).id;
};
const newProject = (extra: object = {}) => make("/proyectos-clientes", { name: `Cocina ${crypto.randomUUID().slice(0, 6)}`, company: kormos, status: "en-curso", ...extra });
const bill = (extra: object = {}) => ({ concept: "Mármol", supplier: "Marmolería de Prueba", company: kormos, project: null, category: materials, date: DAY, total: 100000, currency: "DOP", clientKey: crypto.randomUUID(), ...extra });
const post = (person: Person, url: string, body: object = {}) => app.request("POST", url, { token: person.token, body });
const ok = async (person: Person, url: string, body: object = {}) => {
  const r = await post(person, url, body);
  assert.ok(r.status < 300, `${url}: ${r.text}`);
  return r.json as unknown as { id: number };
};
const owe = async (extra: object = {}) => (await ok(a, "/cuentas-por-pagar/guardar", bill(extra))).id;
const payment = (payable: number, amount: number, extra: object = {}) => ({ kind: "gasto", date: DAY, amount, concept: "Pago", account: bank, company: kormos, category: labor, payable, splits: [{ company: kormos, project: null, amount }], clientKey: crypto.randomUUID(), ...extra });
const pay = async (payable: number, amount: number, extra: object = {}) => (await ok(a, "/movimientos/registrar", payment(payable, amount, extra))).id;
const read = (id: number) => app.payload.findByID({ collection: "cuentas-por-pagar", id, depth: 0 });
const movement = (id: number) => app.payload.findByID({ collection: "movimientos", id, depth: 0 });
const pending = async (id: number) => (await queries.payables(app.payload)).find((p) => p.id === id)!;
const upload = async (person: Person, text: string) => {
  const content = `%PDF-1.4\n% ${text}\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\nstartxref\n0\n%%EOF`;
  const data = new FormData();
  data.set("file", new File([content], "factura.pdf", { type: "application/pdf" }));
  const r = await app.request("POST", "/documentos", { token: person.token, body: data });
  assert.equal(r.status, 201, r.text);
  const doc = r.json.doc as { id: number; filename: string };
  uploaded.push(doc.filename);
  return doc.id;
};

describe("anotar lo que se debe", () => {
  test("no mueve dinero, y un doble toque no crea dos", async () => {
    const lines = (await app.payload.count({ collection: "libro" })).totalDocs;
    const body = bill();
    const results = await Promise.all([1, 2, 3].map(() => post(a, "/cuentas-por-pagar/guardar", body)));
    assert.deepEqual(new Set(results.map((r) => r.status)), new Set([201]), results.map((r) => r.text).join());
    assert.equal(new Set(results.map((r) => r.json.id)).size, 1);
    assert.equal((await app.payload.count({ collection: "libro" })).totalDocs, lines);
    const p = await pending(results[0].json.id as number);
    assert.deepEqual([p.left, p.paid, p.status, p.supplier], [100000, 0, "pendiente", "Marmolería de Prueba"]);
  });

  test("rechaza lo que no cuadra", async () => {
    const foreign = await newProject({ company: arpad });
    for (const [extra, message] of [
      [{ total: 0 }, /mayor que cero/],
      [{ total: 10.5 }, /mayor que cero/],
      [{ supplier: "  " }, /a quién se le debe/],
      [{ dueDate: addDays(DAY, -1) }, /antes de la compra/],
      [{ date: addDays(DAY, 1) }, /futura/],
      [{ currency: "USD" }, /tasa/],
      [{ category: advance }, /no es de gastos/],
      [{ project: foreign }, /no es de la empresa/],
    ] as const) {
      const r = await post(a, "/cuentas-por-pagar/guardar", bill(extra));
      assert.equal(r.status, 400, JSON.stringify(extra));
      assert.match(errorOf(r)!.message, message);
    }
  });

  test("avisa si la misma factura ya se anotó, por número o por archivo", async () => {
    const file = await upload(a, "única");
    await owe({ supplierDocument: "B0100000001", documents: [file] });
    for (const extra of [{ supplierDocument: "B0100000001" }, { documents: [await upload(b, "única")] }]) {
      const r = await post(b, "/cuentas-por-pagar/guardar", bill(extra));
      assert.equal(r.status, 409, r.text);
      await ok(b, "/cuentas-por-pagar/guardar", bill({ ...extra, allowRepeated: true }));
    }
  });
});

describe("pagar", () => {
  test("los pagos parciales bajan lo que falta, y el gasto toma los datos de la cuenta", async () => {
    const project = await newProject();
    const id = await owe({ project, supplierDocument: "F-77", documents: [await upload(a, "de la cuenta")] });
    const paid = await movement(await pay(id, 40000));
    const doc = await read(id);
    assert.deepEqual([paid.supplier, paid.category, paid.splits![0].project, paid.applied, paid.supplierDocument], [doc.supplier, materials, project, 40000, "F-77"]);
    // La factura está en la cuenta: el pago no sale como gasto sin recibo
    assert.equal(paid.hasDocument, true);
    assert.deepEqual([(await pending(id)).left, (await pending(id)).status], [60000, "parcial"]);
    const over = await post(a, "/movimientos/registrar", payment(id, 60001));
    assert.equal(over.status, 400);
    assert.match(errorOf(over)!.message, /le faltan RD\$\s?600\.00/);
    await pay(id, 60000);
    assert.equal((await pending(id)).status, "pagada");
    assert.equal((await post(a, "/movimientos/registrar", payment(id, 1))).status, 409);
  });

  test("dos pagos a la vez no la pasan", async () => {
    const id = await owe();
    const results = await Promise.all([a, b].map((p) => post(p, "/movimientos/registrar", payment(id, 70000))));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 400], results.map((r) => r.text).join());
    assert.equal((await pending(id)).left, 30000);
  });

  test("en dólares, pagada desde una cuenta en pesos", async () => {
    const id = await owe({ currency: "USD", rate: 60, total: 10000 });
    assert.equal((await post(a, "/movimientos/registrar", payment(id, 300000))).status, 400);
    await pay(id, 300000, { applied: 5000 });
    assert.equal((await pending(id)).left, 5000);
    await pay(id, 5000, { account: dollars, rate: 61 });
    assert.equal((await pending(id)).status, "pagada");
  });

  test("no se reparte, ni la paga el registro de otra empresa", async () => {
    const id = await owe();
    assert.equal((await post(a, "/movimientos/registrar", payment(id, 2000, { splits: [{ company: kormos, project: null, amount: 1000 }, { company: arpad, project: null, amount: 1000 }] }))).status, 400);
    assert.equal((await post(a, "/movimientos/registrar", payment(id, 1000, { splits: [{ company: arpad, project: null, amount: 1000 }] }))).status, 400);
    assert.equal((await pending(id)).left, 100000);
  });

  test("anular o corregir un pago devuelve lo que falta", async () => {
    const id = await owe();
    const first = await pay(id, 100000);
    const fixed = await ok(b, `/movimientos/${first}/corregir`, payment(id, 80000, { reason: "Era menos" }));
    assert.equal((await pending(id)).left, 20000);
    await ok(b, `/movimientos/${fixed.id}/anular`, { reason: "No se pagó" });
    assert.equal((await pending(id)).left, 100000);
  });
});

describe("cambiar y anular", () => {
  test("cambiar pide un motivo y guarda qué decía antes", async () => {
    const id = await owe();
    assert.equal((await post(a, `/cuentas-por-pagar/${id}/guardar`, bill({ total: 120000 }))).status, 400);
    await ok(b, `/cuentas-por-pagar/${id}/guardar`, bill({ total: 120000, reason: "Subió el flete" }));
    assert.equal((await read(id)).total, 120000);
    const log = (await app.payload.find({ collection: "bitacora", where: { and: [{ collectionSlug: { equals: "cuentas-por-pagar" } }, { docId: { equals: String(id) } }, { action: { equals: "modificar" } }] } })).docs;
    assert.equal(log.length, 1);
    assert.match(log[0].summary!, /Antes: .*1,000\.00.*Ahora: .*1,200\.00.*Motivo: Subió el flete/);
    assert.equal(log[0].userEmail, b.email);
  });

  test("con pagos no cambia de proveedor ni baja de lo pagado, y no se anula", async () => {
    const id = await owe();
    const paid = await pay(id, 50000);
    const save = (extra: object) => post(a, `/cuentas-por-pagar/${id}/guardar`, bill({ reason: "Cambio de prueba", ...extra }));
    for (const extra of [{ supplier: "Otro proveedor" }, { category: labor }, { company: arpad }, { currency: "USD", rate: 60 }]) assert.equal((await save(extra)).status, 409, JSON.stringify(extra));
    assert.equal((await save({ total: 49999 })).status, 400);
    assert.equal((await save({ total: 50000 })).status, 200);
    assert.equal((await post(a, `/cuentas-por-pagar/${id}/anular`, { reason: "Duplicada" })).status, 409);
    await ok(a, `/movimientos/${paid}/anular`, { reason: "No era" });
    assert.equal((await post(a, `/cuentas-por-pagar/${id}/anular`, { reason: "" })).status, 400);
    await ok(a, `/cuentas-por-pagar/${id}/anular`, { reason: "Duplicada" });
    assert.equal((await post(a, `/cuentas-por-pagar/${id}/anular`, { reason: "Otra vez" })).status, 409);
    assert.equal((await post(a, "/movimientos/registrar", payment(id, 100))).status, 409);
    assert.equal(await pending(id), undefined);
    const doc = await read(id);
    assert.deepEqual([doc.voidReason, Boolean(doc.voidedByName)], ["Duplicada", true]);
  });

  test("agregar la factura después quita el aviso de sus pagos", async () => {
    const id = await owe();
    const paid = await pay(id, 1000);
    assert.equal((await movement(paid)).hasDocument, false);
    await ok(b, `/cuentas-por-pagar/${id}/adjuntar`, { documents: [await upload(b, "llegó tarde")] });
    assert.equal((await movement(paid)).hasDocument, true);
    assert.equal((await read(id)).documents!.length, 1);
  });
});

describe("costo por proyecto", () => {
  const of = async (id: number) => (await projects.projectFinances(app.payload, { id }))[0];

  test("lo que se debe cuenta desde que se anota, y al pagarlo no se cuenta dos veces", async () => {
    const project = await newProject({ price: 1000000, budget: 600000 });
    const income = { kind: "ingreso", date: DAY, amount: 500000, concept: "Anticipo", account: bank, company: kormos, category: advance, splits: [{ company: kormos, project, amount: 500000 }], clientKey: crypto.randomUUID() };
    await ok(a, "/movimientos/registrar", income);
    const id = await owe({ project, total: 200000 });
    let p = await of(project);
    assert.deepEqual([p.income, p.paid, p.owed, p.cost, p.result], [500000, 0, 200000, 200000, 300000]);
    assert.deepEqual([p.expected, p.expectedMargin, p.used], [400000, 40, 33.3]);
    await pay(id, 150000);
    p = await of(project);
    assert.deepEqual([p.paid, p.owed, p.cost, p.result], [150000, 50000, 200000, 300000]);
    assert.deepEqual((await queries.byCategory(app.payload, "gasto", { project })).map((c) => [c.category, c.total]), [[materials, 150000]]);
  });

  test("los dólares por pagar se estiman a su tasa", async () => {
    const project = await newProject();
    await owe({ project, currency: "USD", rate: 60.5, total: 10000 });
    const p = await of(project);
    assert.deepEqual([p.owed, p.used, p.expected], [605000, null, null]);
  });

  test("avisa de lo vencido, lo que vence pronto y el presupuesto", async () => {
    const near = await newProject({ company: arpad, budget: 100000 });
    const over = await newProject({ company: arpad, budget: 100000 });
    const past = await newProject({ company: arpad, price: 50000 });
    const closed = await newProject({ company: arpad, budget: 100, status: "terminado" });
    for (const [project, total, extra] of [[near, 90000, { dueDate: addDays(DAY, 7) }], [over, 100001, { dueDate: addDays(DAY, 8) }], [past, 60000, {}], [closed, 500, {}]] as const) await owe({ company: arpad, project, total, ...extra });
    const list = await projects.notices(app.payload, arpad);
    assert.deepEqual(new Set(list.map((n) => `${n.key} ${n.tone}`)), new Set([`presupuesto-${over} out`, `precio-${past} out`, `presupuesto-${near} order`, "pagar-pronto order"]));
    assert.match(list.find((n) => n.key === "pagar-pronto")!.text, /^1 cuenta por pagar vence .*900\.00/);
    assert.deepEqual([...list].map((n) => n.tone), ["out", "out", "order", "order"]);
  });

  test("el precio y el presupuesto son montos en centavos", async () => {
    const id = await newProject();
    for (const budget of [-1, 0, 10.5]) assert.equal((await app.request("PATCH", `/proyectos-clientes/${id}`, { token: a.token, body: { budget } })).status, 400, String(budget));
    assert.equal((await app.request("PATCH", `/proyectos-clientes/${id}`, { token: a.token, body: { budget: 1050 } })).status, 200);
  });
});

test("el reporte muestra lo que falta por pagar al terminar, y coincide", async () => {
  const month = { kind: "rango", from: `${DAY.slice(0, 4)}-01-01`, to: DAY } as const;
  const r = await report.buildReport(app.payload, month, null);
  const now = (await queries.payables(app.payload)).filter((p) => p.left > 0);
  assert.ok(now.length > 0);
  assert.deepEqual(r.owing.map((p) => [p.id, p.left]), now.map((p) => [p.id, p.left]));
  const before = await report.buildReport(app.payload, { ...month, to: addDays(DAY, -1) }, null);
  assert.equal(before.owing.length, 0);
});

test("lo pagado a un proveedor se suma de sus gastos", async () => {
  const id = await owe({ supplier: "Herrajes Únicos" });
  const supplier = (await read(id)).supplier as number;
  await pay(id, 30000);
  assert.equal(await queries.supplierSpent(app.payload, supplier), 30000);
  assert.equal(await queries.supplierSpent(app.payload, supplier, addDays(DAY, 1)), 0);
  assert.deepEqual((await queries.payables(app.payload, { supplier })).map((p) => p.left), [70000]);
});

describe("permisos y protección", () => {
  test("administración sí; el personal y quien no ha entrado, nada", async () => {
    const { id } = await ok(admin, "/cuentas-por-pagar/guardar", bill());
    assert.equal((await app.request("POST", "/cuentas-por-pagar/guardar", { body: bill() })).status, 401);
    assert.equal((await post(staff, "/cuentas-por-pagar/guardar", bill())).status, 403);
    for (const action of ["guardar", "anular", "adjuntar"]) assert.equal((await post(staff, `/cuentas-por-pagar/${id}/${action}`, bill({ reason: "Porque sí" }))).status, 403, action);
    assert.equal((await app.request("GET", "/cuentas-por-pagar", { token: staff.token })).status, 403);
    assert.equal((await post(staff, "/movimientos/registrar", payment(id, 100))).status, 403);
    assert.equal((await pending(id)).left, 100000);
  });

  test("ni la API ni la base la borran o la reviven", async () => {
    const id = await owe();
    for (const [method, url] of [["POST", "/cuentas-por-pagar"], ["PATCH", `/cuentas-por-pagar/${id}`], ["DELETE", `/cuentas-por-pagar/${id}`]]) assert.equal((await app.request(method, url, { token: a.token, body: { total: 1 } })).status, 403, `${method} ${url}`);
    await ok(a, `/cuentas-por-pagar/${id}/anular`, { reason: "Prueba" });
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    try {
      for (const q of [`DELETE FROM cuentas_por_pagar WHERE id=${id}`, "TRUNCATE cuentas_por_pagar CASCADE", `UPDATE cuentas_por_pagar SET state='vigente' WHERE id=${id}`, `UPDATE cuentas_por_pagar SET total=1 WHERE id=${id}`]) await assert.rejects(db.query(q), /no se borran|no vuelve atrás|no se pueden vaciar/, q);
    } finally {
      await db.end();
    }
  });
});

test("el proyecto se puede crear al anotar la cuenta", async () => {
  const doc = await read(await owe({ projectName: "Remodelación nueva" }));
  const project = await app.payload.findByID({ collection: "proyectos-clientes", id: doc.project as number, depth: 0 });
  assert.deepEqual([project.name, project.company, project.status], ["Remodelación nueva", kormos, "en-curso"]);
});
