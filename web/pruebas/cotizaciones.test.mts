import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { errorOf, startPayload } from "./entorno.mjs";
import type { Paquete, PreciosAracena, Producto } from "../src/payload-types.js";
import { discountLabel, quoteStatusOf } from "../src/payload/finance/billing.js";
import { areaItems, catalogItems, packageItem, pieceItem, withQuoted } from "../src/payload/finance/catalogItems.js";
import { addDays, addWorkdays, today } from "../src/payload/finance/days.js";
import { exchange } from "../src/payload/finance/money.js";
import type { BillSnapshot } from "../src/payload/finance/pdf/render.js";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;

let app: App;
let a: Person, b: Person, staff: Person;
let kormos: number, arpad: number;
const DAY = today();
const FILES = path.join(process.cwd(), "uploads/documentos");

before(async () => {
  app = await startPayload("cotizaciones");
  a = await app.user("direccion", "a@prueba.test");
  b = await app.user("direccion", "b@prueba.test");
  staff = await app.user("personal");
  for (const p of [a, b]) await app.payload.db.updateOne({ collection: "usuarios", id: p.doc.id, data: { email: p.email, twoStepEnabled: true }, req: undefined });
  const companies = (await app.payload.find({ collection: "empresas" })).docs;
  [kormos, arpad] = ["kormos", "arpad"].map((brand) => companies.find((c) => c.brand === brand)!.id);
});
after(async () => {
  for (const d of (await app.payload.find({ collection: "documentos", pagination: false })).docs) fs.rmSync(path.join(FILES, d.filename!), { force: true });
  await app.stop();
});

const form = (extra: object = {}) => ({ company: kormos, client: "Cliente de Prueba", concept: "Cocina", currency: "DOP", lines: [{ description: "Módulo", quantity: 2, unitPrice: 5000000 }], depositPercent: 40, deliveryTime: "6 semanas", clientKey: crypto.randomUUID(), ...extra });
const post = (person: Person, url: string, body: object = {}) => app.request("POST", url, { token: person.token, body });
const ok = async (person: Person, url: string, body: object = {}) => {
  const r = await post(person, url, body);
  assert.ok(r.status < 300, `${url}: ${r.text}`);
  return r.json as unknown as { id: number; number: string };
};
const issued = async (extra: object = {}) => ok(a, `/cotizaciones/${(await ok(a, "/cotizaciones/guardar", form(extra))).id}/emitir`);
const approved = async (extra: object = {}) => {
  const quote = await issued(extra);
  await ok(a, `/cotizaciones/${quote.id}/aprobar`);
  return quote;
};
const read = (id: number) => app.payload.findByID({ collection: "cotizaciones", id, depth: 0 });
const part = (quote: number, unitPrice: number, extra: object = {}) => form({ quote, lines: [{ description: "Parte", quantity: 1, unitPrice }], ...extra });

test("el estado sale de la respuesta, la fecha y lo facturado", () => {
  const q = { state: "emitida" as const, total: 100, billed: 0, dueDay: "2027-01-10" };
  assert.equal(quoteStatusOf(q, "2027-01-10"), "pendiente");
  assert.equal(quoteStatusOf(q, "2027-01-11"), "vencida");
  assert.equal(quoteStatusOf({ ...q, state: "aprobada" }, "2027-01-11"), "aprobada");
  assert.equal(quoteStatusOf({ ...q, state: "aprobada", billed: 40 }, "2027-01-11"), "en-parte");
  assert.equal(quoteStatusOf({ ...q, state: "aprobada", billed: 100 }, "2027-01-11"), "facturada");
  assert.equal(quoteStatusOf({ ...q, state: "rechazada" }, "2027-01-11"), "rechazada");
});

describe("emitir", () => {
  test("toma su propia numeración, guarda el PDF y no toca el dinero", async () => {
    const draft = await ok(a, "/cotizaciones/guardar", form());
    await ok(b, `/cotizaciones/${draft.id}/guardar`, form({ concept: "Cocina y barra" }));
    const preview = await app.request("GET", `/cotizaciones/${draft.id}/vista-previa`, { token: a.token });
    assert.match(preview.text, /^%PDF/);
    const { number } = await ok(a, `/cotizaciones/${draft.id}/emitir`);
    assert.equal(number, "COT-KOR-0001");
    assert.equal((await ok(b, `/cotizaciones/${draft.id}/emitir`)).number, number);
    const doc = await read(draft.id);
    assert.equal(doc.concept, "Cocina y barra");
    assert.equal((doc.snapshot as unknown as BillSnapshot).deliveryTime, "6 semanas");
    const file = await app.payload.findByID({ collection: "documentos", id: doc.pdf as number });
    assert.match(fs.readFileSync(path.join(FILES, file.filename!)).toString("latin1"), /^%PDF/);
    assert.equal((await app.payload.count({ collection: "libro" })).totalDocs, 0);
    assert.equal((await issued({ company: arpad })).number, "COT-ARP-0001");
    // La numeración de las facturas es otra
    const invoice = await ok(a, "/facturas/guardar", form());
    assert.equal((await ok(a, `/facturas/${invoice.id}/emitir`)).number, "FAC-KOR-0001");
  });

  test("lo emitido no cambia ni se borra, tampoco entrando a la base", async () => {
    const { id } = await issued();
    assert.equal((await post(a, `/cotizaciones/${id}/guardar`, form())).status, 409);
    assert.equal((await post(a, `/cotizaciones/${id}/descartar`)).status, 409);
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    for (const sql of [`UPDATE cotizaciones SET total = 1 WHERE id = ${id}`, `UPDATE cotizaciones SET state = 'borrador' WHERE id = ${id}`, `DELETE FROM cotizaciones WHERE id = ${id}`, "TRUNCATE cotizaciones CASCADE"]) await assert.rejects(db.query(sql), sql);
    await db.end();
    const draft = await ok(a, "/cotizaciones/guardar", form());
    await ok(a, `/cotizaciones/${draft.id}/descartar`);
    assert.equal((await app.payload.count({ collection: "cotizaciones", where: { id: { equals: draft.id } } })).totalDocs, 0);
  });

  test("rechaza fechas y datos que no cuadran", async () => {
    for (const extra of [{ client: "" }, { lines: [] }, { company: 999 }]) assert.equal((await post(a, "/cotizaciones/guardar", form(extra))).status, 400);
    for (const extra of [{ date: addDays(DAY, 1) }, { date: DAY, dueDate: addDays(DAY, -1) }]) {
      const { id } = await ok(a, "/cotizaciones/guardar", form(extra));
      assert.equal((await post(a, `/cotizaciones/${id}/emitir`)).status, 400);
    }
  });
});

test("el PDF lleva el teléfono y la dirección, y quedan en la ficha del cliente", async () => {
  const { id } = await issued({ client: "Cliente Con Datos", clientPhone: "809-555-0100", clientAddress: "Calle 1", company: arpad });
  const { client, company } = (await read(id)).snapshot as unknown as BillSnapshot;
  assert.deepEqual([client.phone, client.address, company.instagram], ["809-555-0100", "Calle 1", "arpadstudio_"]);
  // Sin escribirlos otra vez, siguen ahí
  assert.equal(((await read((await issued({ client: "cliente con datos" })).id)).snapshot as unknown as BillSnapshot).client.phone, "809-555-0100");
  assert.equal(addWorkdays("2026-12-29", 7), "2027-01-07");
});

test("una cotización larga pasa a otra hoja sin perder nada", async () => {
  const lines = Array.from({ length: 60 }, (_, i) => ({ description: `Módulo ${i + 1}`, quantity: 1, unitPrice: 10000 }));
  const draft = await ok(a, "/cotizaciones/guardar", form({ lines, notes: "Condición del trabajo. ".repeat(80) }));
  const { text } = await app.request("GET", `/cotizaciones/${draft.id}/vista-previa`, { token: a.token });
  const pages = text.match(/\/Type \/Page\b/g)!.length;
  assert.ok(pages >= 3 && pages <= 6, String(pages));
});

describe("respuesta y versiones", () => {
  test("se aprueba, se rechaza y se cambia de idea; queda quién lo anotó", async () => {
    const draft = await ok(a, "/cotizaciones/guardar", form());
    assert.equal((await post(a, `/cotizaciones/${draft.id}/aprobar`)).status, 409);
    const { id } = await issued();
    await ok(b, `/cotizaciones/${id}/rechazar`, { reason: "Muy cara" });
    let doc = await read(id);
    assert.deepEqual([doc.state, doc.answerNote], ["rechazada", "Muy cara"]);
    await ok(a, `/cotizaciones/${id}/aprobar`);
    doc = await read(id);
    assert.equal(doc.state, "aprobada");
    assert.ok(doc.answeredByName && doc.answeredAt);
    const log = await app.payload.find({ collection: "bitacora", where: { and: [{ collectionSlug: { equals: "cotizaciones" } }, { docId: { equals: String(id) } }] } });
    assert.equal(log.totalDocs, 3);
  });

  test("cambiarla emite otra versión y conserva la anterior", async () => {
    const old = await issued();
    const body = { ...form({ concept: "Cocina, versión 2" }), reason: "Pidió otra madera" };
    const [one, two] = await Promise.all([ok(b, `/cotizaciones/${old.id}/corregir`, body), ok(b, `/cotizaciones/${old.id}/corregir`, body)]);
    assert.equal(one.id, two.id);
    const [before, now] = [await read(old.id), await read(one.id)];
    assert.deepEqual([before.state, before.replacedBy, now.state, now.replaces], ["anulada", one.id, "emitida", old.id]);
    assert.equal((await post(a, `/cotizaciones/${old.id}/aprobar`)).status, 409);
  });

  test("anular pide motivo", async () => {
    const { id } = await issued();
    assert.equal((await post(a, `/cotizaciones/${id}/anular`)).status, 400);
    await ok(a, `/cotizaciones/${id}/anular`, { reason: "Duplicada" });
    assert.equal((await read(id)).state, "anulada");
  });
});

describe("facturar", () => {
  test("solo una aprobada, con la misma empresa y moneda", async () => {
    const { id } = await issued();
    assert.equal((await post(a, "/facturas/guardar", form({ quote: id }))).status, 409);
    await ok(a, `/cotizaciones/${id}/aprobar`);
    for (const extra of [{ company: arpad }, { currency: "USD" }]) assert.equal((await post(a, "/facturas/guardar", form({ quote: id, ...extra }))).status, 409);
    const invoice = await ok(a, "/facturas/guardar", form({ quote: id }));
    const { number } = await ok(a, `/facturas/${invoice.id}/emitir`);
    const doc = await app.payload.findByID({ collection: "facturas", id: invoice.id, depth: 0 });
    assert.match(number, /^FAC-/);
    assert.equal(doc.quote, id);
    assert.equal((doc.snapshot as unknown as BillSnapshot).quote, (await read(id)).number);
  });

  test("varias facturas nunca pasan de lo aprobado, ni emitidas a la vez", async () => {
    const { id } = await approved();
    const drafts = [];
    for (let i = 0; i < 3; i++) drafts.push(await ok(a, "/facturas/guardar", part(id, 4000000)));
    const results = await Promise.all(drafts.map((d, i) => post(i % 2 ? a : b, `/facturas/${d.id}/emitir`)));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 409]);
    const over = await post(a, "/facturas/guardar", part(id, 2000001));
    assert.equal(over.status, 409);
    assert.match(errorOf(over)!.message, /20,000\.00/);
    const last = await ok(a, "/facturas/guardar", part(id, 2000000));
    await ok(a, `/facturas/${last.id}/emitir`);
    assert.match(errorOf(await post(a, "/facturas/guardar", part(id, 1)))!.message, /completa/);
  });

  test("con facturas no cambia la respuesta; al anularlas vuelve a quedar libre", async () => {
    const { id } = await approved();
    const invoice = await ok(a, "/facturas/guardar", form({ quote: id }));
    await ok(a, `/facturas/${invoice.id}/emitir`);
    for (const step of ["rechazar", "anular", "corregir"]) assert.equal((await post(a, `/cotizaciones/${id}/${step}`, { ...form(), reason: "Prueba" })).status, 409, step);
    // Corregir la factura ocupa el lugar de la original, sin sumar dos veces
    const fixed = await ok(a, `/facturas/${invoice.id}/corregir`, { ...form({ concept: "Cocina corregida" }), reason: "Nombre" });
    assert.equal((await app.payload.findByID({ collection: "facturas", id: fixed.id, depth: 0 })).quote, id);
    assert.equal((await post(a, `/facturas/${fixed.id}/corregir`, { ...form({ lines: [{ description: "x", quantity: 1, unitPrice: 10000001 }] }), reason: "Subir" })).status, 409);
    await ok(a, `/facturas/${fixed.id}/anular`, { reason: "No se hizo" });
    await ok(a, `/cotizaciones/${id}/rechazar`);
  });
});

test("sin permiso de finanzas no se ve ni se toca", async () => {
  const { id } = await issued();
  for (const token of [undefined, staff.token]) {
    for (const url of ["guardar", ...["guardar", "emitir", "aprobar", "rechazar", "corregir", "anular", "descartar", "enviar"].map((s) => `${id}/${s}`)]) {
      const r = await app.request("POST", `/cotizaciones/${url}`, { token, body: form({ reason: "Prueba" }) });
      assert.ok([401, 403].includes(r.status), `${url}: ${r.status}`);
    }
    assert.ok([401, 403].includes((await app.request("GET", `/cotizaciones/${id}/vista-previa`, { token })).status));
    assert.equal((await app.request("GET", "/cotizaciones", { token })).status, 403);
  }
  for (const method of ["PATCH", "DELETE"]) assert.equal((await app.request(method, `/cotizaciones/${id}`, { token: a.token, body: { total: 1 } })).status, 403);
  assert.equal((await post(a, `/cotizaciones/${id}/enviar`, { to: "x@prueba.test" })).status, 503);
});

describe("sin salir de la cotización", () => {
  const project = (id: unknown) => app.payload.findByID({ collection: "proyectos-clientes", id: id as number, depth: 0 });
  const client = (id: unknown) => app.payload.findByID({ collection: "clientes", id: id as number, depth: 0 });

  test("crea al cliente con sus datos y el proyecto, una sola vez", async () => {
    const extra = { client: "Clienta Nueva", clientPhone: "809-555-0101", clientEmail: "nueva@prueba.test", clientAddress: "Calle 1", projectName: "Cocina de la clienta" };
    const first = await read((await ok(a, "/cotizaciones/guardar", form(extra))).id);
    const person = await client(first.client);
    assert.deepEqual([person.name, person.phone, person.email, person.address], ["Clienta Nueva", "809-555-0101", "nueva@prueba.test", "Calle 1"]);
    const work = await project(first.project);
    assert.deepEqual([work.name, work.company, work.client, work.status], ["Cocina de la clienta", kormos, first.client, "en-curso"]);
    // Escrito otra vez es el mismo; en otra empresa es otro
    const again = await read((await ok(a, "/cotizaciones/guardar", form({ ...extra, projectName: " cocina DE la clienta " }))).id);
    assert.equal(again.project, first.project);
    const other = await read((await ok(a, "/cotizaciones/guardar", form({ ...extra, company: arpad }))).id);
    assert.notEqual(other.project, first.project);
  });
  test("si algo falla, no queda ni el cliente ni el proyecto", async () => {
    const r = await post(a, "/cotizaciones/guardar", form({ client: "Quien no llegó", clientEmail: "sin-arroba", projectName: "Proyecto que no llegó" }));
    assert.equal(r.status, 400);
    assert.match(errorOf(r)!.message, /correo/);
    for (const [collection, name] of [["clientes", "Quien no llegó"], ["proyectos-clientes", "Proyecto que no llegó"]] as const) assert.equal((await app.payload.count({ collection, where: { name: { equals: name } } })).totalDocs, 0);
  });
  test("sin concepto usa lo que se ofrece", async () => {
    const lines = ["Paquete Premium\nHasta 400 m²", "Render de sala", "Render de cocina"].map((description) => ({ description, quantity: 1, unitPrice: 100 }));
    assert.equal((await read((await ok(a, "/cotizaciones/guardar", form({ concept: "", lines }))).id)).concept, "Paquete Premium y 2 más");
  });
  test("el descuento en porcentaje se calcula sobre todo y sale con su porcentaje", async () => {
    const lines = [{ description: "Uno", quantity: 2, unitPrice: 5000000 }, { description: "Dos", quantity: 1, unitPrice: 2500050 }];
    const doc = await read((await issued({ lines, discountType: "porcentaje", discountValue: 10 })).id);
    assert.deepEqual([doc.subtotal, doc.discount, doc.total], [12500050, 1250005, 11250045]);
    assert.equal((doc.snapshot as unknown as BillSnapshot).discountPercent, 10);
  });
  test("al aprobarla se abre su proyecto, y el precio acordado sigue a lo aprobado", async () => {
    const first = await issued({ client: "Cliente del Proyecto" });
    await ok(a, `/cotizaciones/${first.id}/aprobar`, { projectName: "Apartamento del cliente" });
    const id = (await read(first.id)).project;
    assert.equal((await project(id)).price, 10000000);
    const second = await approved({ project: id, lines: [{ description: "Extra", quantity: 1, unitPrice: 500000 }] });
    assert.equal((await project(id)).price, 10500000);
    await ok(a, `/cotizaciones/${second.id}/rechazar`);
    assert.equal((await project(id)).price, 10000000);
    // Un precio escrito a mano manda
    await app.payload.update({ collection: "proyectos-clientes", id: id as number, data: { price: 9900000 } });
    await ok(a, `/cotizaciones/${second.id}/aprobar`);
    assert.equal((await project(id)).price, 9900000);
    // En dólares no se inventa una tasa
    const dollars = await issued({ currency: "USD" });
    await ok(a, `/cotizaciones/${dollars.id}/aprobar`, { projectName: "Proyecto en dólares" });
    assert.equal((await project((await read(dollars.id)).project)).price ?? null, null);
    // Sin pedirlo, no se crea nada
    assert.equal((await read((await approved()).id)).project ?? null, null);
  });
});

describe("catálogo de cada empresa", () => {
  const line = (description: string, unitPrice: number) => [{ description, quantity: 1, unitPrice, amount: unitPrice }];
  test("cada ficha trae su nombre, su descripción y su precio en centavos", () => {
    const piece = pieceItem({ name: "Mesa Uno", code: "KR-1", category: { name: "Mesas" }, width: 80, depth: 40, height: 45, materials: [{ label: "Tope", value: "Roble" }], priceAmount: 120.5, priceCurrency: "US$" } as unknown as Producto, 1);
    assert.deepEqual(piece, { company: 1, group: "Mesas", name: "Mesa Uno", detail: "KR-1 · 80 × 40 × 45 cm (ancho, fondo y alto) · Roble", price: 12050, currency: "USD", note: null });
    // Lo que no cabe se deja fuera entero, sin cortar frases
    const pack = packageItem({ name: "Premium", scale: "Hasta 400 m²", includes: ["Seis renders", "x".repeat(130), "Otro"], priceAmount: 1500, priceCurrency: "US$" } as unknown as Paquete, 2);
    assert.deepEqual([pack.name, pack.detail], ["Paquete Premium", "Hasta 400 m² · Seis renders"]);
    const [area] = areaItems({ currency: "US$", exterior: [{ area: "Fachadas", priceFrom: 150, priceTo: 1500 }] } as unknown as PreciosAracena, 2);
    assert.deepEqual([area.name, area.price, area.note], ["Render de fachadas", 15000, "En el sitio: de US$ 150.00 a US$ 1,500.00."]);
  });
  test("lo que no tiene precio toma el último que se cotizó, y lo escrito a mano se puede volver a escoger", () => {
    const service = { company: 1, group: "Servicios", name: "Remodelación", detail: "", price: null, currency: "DOP" as const, note: null };
    const priced = { ...service, name: "Mesa", price: 100 };
    const all = withQuoted([service, priced], [
      { company: 1, currency: "USD", lines: line("remodelación\nBaño", 900) },
      { company: 1, currency: "DOP", lines: [...line("Remodelación", 500), ...line("Mesa", 80), ...line("Instalación\nEn obra", 70), ...line("Parte de «Cocina», cotización COT-1", 5)] },
      { company: 2, currency: "DOP", lines: line("Mesa", 60) },
    ]);
    assert.deepEqual(all.map((i) => [i.company, i.name, i.price, i.currency]), [[1, "Remodelación", 900, "USD"], [1, "Mesa", 100, "DOP"], [1, "Instalación", 70, "DOP"], [2, "Mesa", 60, "DOP"]]);
    assert.equal(service.price, null);
  });
  test("se arma con las fichas del sitio", async () => {
    const companies = (await app.payload.find({ collection: "empresas" })).docs;
    assert.ok((await catalogItems(app.payload, companies)).some((i) => i.company === kormos && i.name === "Módulo" && i.price === 5000000));
  });
});

test("cambia de moneda a la tasa del día, al centavo", () => {
  assert.equal(exchange(30000, "USD", "DOP", 58.25), 1747500);
  assert.equal(exchange(1747500, "DOP", "USD", 58.25), 30000);
  assert.equal(exchange(100, "DOP", "USD", 60), 2);
  assert.equal(exchange(777, "USD", "USD", 60), 777);
});
test("el descuento dice siempre su porcentaje", () => {
  assert.equal(discountLabel({ subtotal: 10000, discount: 1000, percent: 10 }), "Descuento (10 %)");
  assert.equal(discountLabel({ subtotal: 12000, discount: 1000 }), "Descuento (8.33 %)");
  assert.equal(discountLabel({ subtotal: 10_000_000, discount: 1 }), "Descuento");
});
