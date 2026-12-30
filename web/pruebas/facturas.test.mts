import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { errorOf, startPayload } from "./entorno.mjs";
import { computeBill, percentOf, schedule, statusOf } from "../src/payload/finance/billing.js";
import { addDays, today } from "../src/payload/finance/days.js";
import type { BillSnapshot } from "../src/payload/finance/pdf/render.js";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;

let app: App;
let a: Person, b: Person, admin: Person, staff: Person;
let kormos: number, arpad: number, bank: number, dollars: number, deposit: number, project: number;
const DAY = today();
const FILES = path.join(process.cwd(), "uploads/documentos");

before(async () => {
  app = await startPayload("facturas");
  a = await app.user("direccion", "a@prueba.test");
  b = await app.user("direccion", "b@prueba.test");
  admin = await app.user("administracion");
  staff = await app.user("personal");
  for (const p of [a, b, admin]) await app.payload.db.updateOne({ collection: "usuarios", id: p.doc.id, data: { email: p.email, twoStepEnabled: true }, req: undefined });
  const companies = (await app.payload.find({ collection: "empresas" })).docs;
  [kormos, arpad] = ["kormos", "arpad"].map((brand) => companies.find((c) => c.brand === brand)!.id);
  deposit = (await app.payload.find({ collection: "categorias-finanzas", where: { name: { equals: "Anticipo" } } })).docs[0].id;
  const make = async (url: string, body: object) => ((await app.request("POST", url, { token: a.token, body })).json.doc as { id: number }).id;
  bank = await make("/cuentas", { name: "Banco", type: "banco", currency: "DOP" });
  dollars = await make("/cuentas", { name: "Dólares", type: "banco", currency: "USD" });
  project = await make("/proyectos-clientes", { name: "Cocina", company: kormos, status: "en-curso" });
});
after(async () => {
  const docs = (await app.payload.find({ collection: "documentos", pagination: false })).docs;
  for (const d of docs) fs.rmSync(path.join(FILES, d.filename!), { force: true });
  await app.stop();
});

const form = (extra: object = {}) => ({ company: kormos, client: "Cliente de Prueba", project, concept: "Cocina", currency: "DOP", lines: [{ description: "Módulo", quantity: 2, unitPrice: 5000000 }], depositPercent: 50, clientKey: crypto.randomUUID(), ...extra });
const post = (person: Person, url: string, body: object = {}) => app.request("POST", url, { token: person.token, body });
const ok = async (person: Person, url: string, body: object = {}) => {
  const r = await post(person, url, body);
  assert.ok(r.status < 300, `${url}: ${r.text}`);
  return r.json as unknown as { id: number; number: string; url: string };
};
const issued = async (extra: object = {}) => {
  const { id } = await ok(a, "/facturas/guardar", form(extra));
  return ok(a, `/facturas/${id}/emitir`);
};
const read = (id: number) => app.payload.findByID({ collection: "facturas", id, depth: 0 });
const paid = async (id: number) => (await app.payload.find({ collection: "movimientos", where: { invoice: { equals: id }, state: { not_equals: "anulado" } }, pagination: false })).docs.reduce((t, m) => t + m.applied!, 0);
const payment = (invoice: number | null, amount: number, extra: object = {}) => ({ kind: "ingreso", date: DAY, amount, concept: "Pago", account: bank, company: kormos, category: deposit, splits: [{ company: kormos, project: null, amount }], invoice, clientKey: crypto.randomUUID(), ...extra });

describe("cuentas", () => {
  test("cantidades, descuentos y anticipo no pierden centavos", () => {
    const bill = computeBill([{ description: "x", quantity: 2.5, unitPrice: 1250050 }, { description: "y", quantity: 0.333, unitPrice: 100 }], "porcentaje", 5);
    assert.ok(typeof bill !== "string");
    assert.deepEqual(bill.lines.map((l) => l.amount), [3125125, 33]);
    assert.equal(bill.discount + bill.total, bill.subtotal);
    for (const total of [1, 99, 100001, 7125291]) for (const p of [0.01, 33.33, 50, 75]) assert.equal(schedule(total, p).reduce((t, x) => t + x.amount, 0), total);
    assert.equal(percentOf(10000, 75), 7500);
    for (const bad of [[], [{ description: "", quantity: 1, unitPrice: 1 }], [{ description: "x", quantity: 0, unitPrice: 1 }], [{ description: "x", quantity: 1.0001, unitPrice: 1 }], [{ description: "x", quantity: 1, unitPrice: 1.5 }]]) assert.equal(typeof computeBill(bad, "monto", 0), "string");
    assert.equal(typeof computeBill([{ description: "x", quantity: 1, unitPrice: 100 }], "monto", 100), "string");
  });
  test("el estado sale de los cobros y la fecha", () => {
    const f = { state: "emitida" as const, total: 100, paid: 0, dueDay: "2027-01-10" };
    assert.equal(statusOf(f, "2027-01-10"), "pendiente");
    assert.equal(statusOf(f, "2027-01-11"), "vencida");
    assert.equal(statusOf({ ...f, paid: 40 }, "2027-01-05"), "parcial");
    assert.equal(statusOf({ ...f, paid: 100 }, "2028-01-01"), "pagada");
    assert.equal(statusOf({ ...f, state: "anulada" }, "2028-01-01"), "anulada");
  });
});

describe("emitir", () => {
  test("el borrador se cambia y se borra; al emitirse toma número y guarda su PDF", async () => {
    const { id } = await ok(a, "/facturas/guardar", form());
    await ok(b, `/facturas/${id}/guardar`, form({ concept: "Cocina y barra" }));
    const preview = await app.request("GET", `/facturas/${id}/vista-previa`, { token: a.token });
    assert.equal(preview.headers.get("content-type"), "application/pdf");
    assert.match(preview.text, /^%PDF/);
    const { number } = await ok(a, `/facturas/${id}/emitir`);
    assert.match(number, /^FAC-KOR-\d{4}$/);
    const doc = await read(id);
    assert.equal(doc.concept, "Cocina y barra");
    assert.equal(doc.total, 10000000);
    const file = await app.payload.findByID({ collection: "documentos", id: doc.pdf as number });
    assert.match(fs.readFileSync(path.join(FILES, file.filename!)).subarray(0, 5).toString(), /^%PDF-/);
    // Emitir otra vez no gasta otro número
    assert.equal((await ok(b, `/facturas/${id}/emitir`)).number, number);
    assert.equal((await post(a, `/facturas/${id}/guardar`, form())).status, 409);
    assert.equal((await post(a, `/facturas/${id}/descartar`)).status, 409);
    const draft = await ok(a, "/facturas/guardar", form());
    await ok(a, `/facturas/${draft.id}/descartar`);
    assert.equal((await app.payload.count({ collection: "facturas", where: { id: { equals: draft.id } } })).totalDocs, 0);
  });

  test("cada empresa lleva su cuenta, sin repetidos ni huecos aunque se emita a la vez", async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await ok(a, "/facturas/guardar", form({ company: arpad, project: null }))).id);
    const numbers = (await Promise.all(ids.map((id, i) => ok(i % 2 ? a : b, `/facturas/${id}/emitir`)))).map((r) => r.number).sort();
    assert.deepEqual(numbers, [1, 2, 3, 4, 5].map((n) => `FAC-ARP-000${n}`));
    // Una emisión que falla no gasta número
    const bad = await ok(a, "/facturas/guardar", form({ company: arpad, project: null, date: DAY, dueDate: addDays(DAY, -3) }));
    assert.equal((await post(a, `/facturas/${bad.id}/emitir`)).status, 400);
    assert.equal((await issued({ company: arpad, project: null })).number, "FAC-ARP-0006");
  });

  test("lo emitido no cambia aunque cambie el cliente, ni entrando a la base", async () => {
    const { id } = await issued({ client: "Cliente Antiguo" });
    const doc = await read(id);
    await app.payload.update({ collection: "clientes", id: doc.client as number, data: { name: "Cliente Nuevo" } });
    assert.equal(((await read(id)).snapshot as unknown as BillSnapshot).client.name, "Cliente Antiguo");
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    for (const sql of [`UPDATE facturas SET total = 1 WHERE id = ${id}`, `UPDATE facturas SET snapshot = '{}' WHERE id = ${id}`, `UPDATE facturas SET state = 'borrador' WHERE id = ${id}`, `DELETE FROM facturas WHERE id = ${id}`, "TRUNCATE facturas CASCADE"]) await assert.rejects(db.query(sql), sql);
    await db.end();
  });

  test("sin concepto toma el de sus líneas", async () => {
    const { id } = await ok(a, "/facturas/guardar", form({ concept: " ", lines: [{ description: "Mesa a la medida\nRoble", quantity: 1, unitPrice: 100 }] }));
    assert.equal((await read(id)).concept, "Mesa a la medida");
  });

  test("rechaza lo que falta o no cuadra", async () => {
    for (const extra of [{ client: "" }, { lines: [] }, { company: 999 }, { company: arpad }, { date: "2027-02-31" }, { depositPercent: 101 }, { lines: [{ description: "x", quantity: -1, unitPrice: 100 }] }, { discountType: "monto", discountValue: 10000000 }]) {
      const r = await post(a, "/facturas/guardar", form(extra));
      assert.equal(r.status, 400, JSON.stringify(extra));
      assert.ok(errorOf(r)?.message);
    }
    const future = await ok(a, "/facturas/guardar", form({ date: addDays(DAY, 1) }));
    assert.equal((await post(a, `/facturas/${future.id}/emitir`)).status, 400);
  });
});

describe("cobrar", () => {
  test("los abonos bajan el pendiente, heredan el proyecto y no se pasan", async () => {
    const { id } = await issued();
    const first = await ok(a, "/movimientos/registrar", payment(id, 4000000));
    const m = await app.payload.findByID({ collection: "movimientos", id: first.id, depth: 0 });
    assert.equal(m.splits![0].project, project);
    assert.ok(m.client);
    assert.equal((await post(a, "/movimientos/registrar", payment(id, 6000001))).status, 400);
    // Dos cobros a la vez por todo lo que falta: solo entra uno
    const both = await Promise.all([post(a, "/movimientos/registrar", payment(id, 6000000)), post(b, "/movimientos/registrar", payment(id, 6000000))]);
    assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
    assert.equal(await paid(id), 10000000);
    // Anular un cobro lo devuelve a pendiente
    await ok(a, `/movimientos/${first.id}/anular`, { reason: "Se devolvió" });
    assert.equal(await paid(id), 6000000);
  });

  test("no se cobra un borrador, una de otra empresa ni una anulada", async () => {
    const draft = await ok(a, "/facturas/guardar", form());
    assert.equal((await post(a, "/movimientos/registrar", payment(draft.id, 100))).status, 409);
    const other = await issued({ company: arpad, project: null });
    assert.equal((await post(a, "/movimientos/registrar", payment(other.id, 100))).status, 400);
    await ok(a, `/facturas/${other.id}/anular`, { reason: "Duplicada" });
    assert.equal((await post(a, "/movimientos/registrar", payment(other.id, 100, { splits: [{ company: arpad, project: null, amount: 100 }] }))).status, 409);
    assert.equal((await post(a, `/facturas/${other.id}/anular`, { reason: "Otra vez" })).status, 409);
  });

  test("en otra moneda hay que decir cuánto abona", async () => {
    const { id } = await issued({ currency: "USD", lines: [{ description: "Diseño", quantity: 1, unitPrice: 100000 }] });
    assert.equal((await post(a, "/movimientos/registrar", payment(id, 3000000))).status, 400);
    await ok(a, "/movimientos/registrar", payment(id, 3000000, { applied: 50000 }));
    await ok(a, "/movimientos/registrar", payment(id, 50000, { account: dollars, rate: 60 }));
    assert.equal(await paid(id), 100000);
  });

  test("un ingreso anterior se enlaza después, sin duplicarlo", async () => {
    const { id } = await issued();
    const loose = await ok(a, "/movimientos/registrar", payment(null, 2000000, { splits: [{ company: kormos, project, amount: 2000000 }] }));
    await ok(a, `/facturas/${id}/enlazar`, { movement: loose.id });
    assert.equal(await paid(id), 2000000);
    assert.equal((await post(a, `/facturas/${id}/enlazar`, { movement: loose.id })).status, 409);
    const elsewhere = await ok(a, "/movimientos/registrar", payment(null, 100));
    assert.equal((await post(a, `/facturas/${id}/enlazar`, { movement: elsewhere.id })).status, 400);
  });

  test("corregir un cobro conserva la factura", async () => {
    const { id } = await issued();
    const p = await ok(a, "/movimientos/registrar", payment(id, 10000000));
    await ok(a, `/movimientos/${p.id}/corregir`, { ...payment(id, 9000000), reason: "Era menos" });
    assert.equal(await paid(id), 9000000);
  });
});

describe("corregir y anular", () => {
  test("con cobros no se anula; corregida, la nueva se queda con ellos", async () => {
    const old = await issued();
    await ok(a, "/movimientos/registrar", payment(old.id, 4000000));
    assert.equal((await post(a, `/facturas/${old.id}/anular`, { reason: "Error" })).status, 409);
    const lower = { lines: [{ description: "Módulo", quantity: 1, unitPrice: 3000000 }] };
    assert.equal((await post(a, `/facturas/${old.id}/corregir`, { ...form(lower), reason: "Precio" })).status, 409);
    assert.equal((await post(a, `/facturas/${old.id}/corregir`, { ...form({ project: null }), reason: "Proyecto" })).status, 409);
    assert.equal((await read(old.id)).state, "emitida");
    const body = { ...form({ lines: [{ description: "Módulo", quantity: 1, unitPrice: 8000000 }] }), reason: "Se quitó un módulo" };
    const [one, two] = await Promise.all([ok(b, `/facturas/${old.id}/corregir`, body), ok(b, `/facturas/${old.id}/corregir`, body)]);
    assert.equal(one.id, two.id);
    const [before, now] = [await read(old.id), await read(one.id)];
    assert.deepEqual([before.state, before.replacedBy, before.voidReason], ["anulada", one.id, "Se quitó un módulo"]);
    assert.deepEqual([now.state, now.replaces, now.total], ["emitida", old.id, 8000000]);
    assert.notEqual(now.number, before.number);
    assert.equal(await paid(old.id), 0);
    assert.equal(await paid(one.id), 4000000);
  });
});

describe("recibos de pago", () => {
  test("un número y un PDF por cobro, aunque se pida dos veces a la vez", async () => {
    const { id } = await issued();
    const p = await ok(a, "/movimientos/registrar", payment(id, 5000000));
    const [x, y] = await Promise.all([ok(a, `/movimientos/${p.id}/recibo`), ok(b, `/movimientos/${p.id}/recibo`)]);
    assert.match(x.number, /^REC-KOR-\d{4}$/);
    assert.equal(x.number, y.number);
    assert.ok(x.url);
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    await assert.rejects(db.query(`UPDATE movimientos SET receipt_number = 'X' WHERE id = ${p.id}`));
    await db.end();
    await ok(a, `/movimientos/${p.id}/anular`, { reason: "Rebotó" });
    assert.equal((await post(a, `/movimientos/${p.id}/recibo`)).status, 409);
  });
  test("sin correo configurado lo dice, y no lo da por enviado", async () => {
    const { id } = await issued();
    assert.equal((await post(a, `/facturas/${id}/enviar`, { to: "no es correo" })).status, 400);
    assert.equal((await post(a, `/facturas/${id}/enviar`, { to: "x@prueba.test" })).status, 503);
    assert.equal((await read(id)).lastSentAt ?? null, null);
  });
});

test("solo dirección y administración, y nadie escribe directo", async () => {
  const { id } = await ok(admin, "/facturas/guardar", form());
  await ok(admin, `/facturas/${id}/emitir`);
  const pdf = await app.payload.findByID({ collection: "documentos", id: (await read(id)).pdf as number });
  for (const token of [staff.token, undefined]) {
    for (const url of ["/facturas/guardar", `/facturas/${id}/guardar`, `/facturas/${id}/emitir`, `/facturas/${id}/corregir`, `/facturas/${id}/anular`, `/facturas/${id}/descartar`, `/facturas/${id}/enlazar`, `/facturas/${id}/enviar`, "/movimientos/1/recibo", "/movimientos/1/enviar-recibo"]) {
      assert.ok([401, 403].includes((await app.request("POST", url, { token, body: { ...form(), reason: "prueba", to: "x@prueba.test" } })).status), url);
    }
    assert.ok([401, 403].includes((await app.request("GET", `/facturas/${id}/vista-previa`, { token })).status));
    assert.ok([401, 403, 404].includes((await app.request("GET", `/documentos/file/${encodeURIComponent(pdf.filename!)}`, { token })).status));
    assert.equal((await app.request("GET", "/facturas", { token })).status, 403);
  }
  for (const slug of ["facturas", "numeraciones"]) {
    assert.equal((await app.request("POST", `/${slug}`, { token: a.token, body: form() })).status, 403);
    assert.equal((await app.request("PATCH", `/${slug}/${id}`, { token: a.token, body: { total: 1 } })).status, 403);
    assert.equal((await app.request("DELETE", `/${slug}/${id}`, { token: a.token })).status, 403);
  }
});
