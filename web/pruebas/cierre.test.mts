import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import pg from "pg";
import { errorOf, startPayload } from "./entorno.mjs";
import { today } from "../src/payload/finance/days.js";
import { monthDays } from "../src/payload/finance/period.js";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;

let app: App;
let queries: typeof import("../src/payload/finance/queries.js");
let report: typeof import("../src/payload/finance/report.js");
let reconcile: typeof import("../src/payload/finance/reconcile.js");
let a: Person, b: Person, admin: Person, staff: Person;
let kormos: number, arpad: number, bank: number, other: number, materials: number, advance: number;
const DAY = today();
// Meses pasados: el registro de prueba empieza en enero de 2026
const [JAN, FEB, MAR] = ["2026-01", "2026-02", "2026-03"];
const FILES = path.join(process.cwd(), "uploads/documentos");

before(async () => {
  app = await startPayload("cierre");
  [queries, report, reconcile] = await Promise.all([import("../src/payload/finance/queries.js"), import("../src/payload/finance/report.js"), import("../src/payload/finance/reconcile.js")]);
  a = await app.user("direccion", "a@prueba.test");
  b = await app.user("direccion", "b@prueba.test");
  admin = await app.user("administracion");
  staff = await app.user("personal");
  for (const p of [a, b, admin]) await app.payload.db.updateOne({ collection: "usuarios", id: p.doc.id, data: { email: p.email, twoStepEnabled: true }, req: undefined });
  const companies = (await app.payload.find({ collection: "empresas" })).docs;
  [kormos, arpad] = ["kormos", "arpad"].map((brand) => companies.find((c) => c.brand === brand)!.id);
  const categories = (await app.payload.find({ collection: "categorias-finanzas", limit: 50 })).docs;
  materials = categories.find((c) => c.name === "Materiales")!.id;
  advance = categories.find((c) => c.name === "Anticipo")!.id;
  const make = async (body: object) => ((await app.request("POST", "/cuentas", { token: a.token, body })).json.doc as { id: number }).id;
  bank = await make({ name: "Banco", type: "banco", currency: "DOP" });
  other = await make({ name: "Otro banco", type: "banco", currency: "DOP" });
});
after(async () => {
  for (const d of (await app.payload.find({ collection: "documentos", pagination: false })).docs) fs.rmSync(path.join(FILES, d.filename!), { force: true });
  await app.stop();
});

const expense = (date: string, amount = 100000, extra: object = {}) => ({ kind: "gasto", date, amount, concept: "Madera", account: bank, company: kormos, category: materials, splits: [{ company: kormos, project: null, amount }], approve: true, clientKey: crypto.randomUUID(), ...extra });
const income = (date: string, amount: number) => expense(date, amount, { kind: "ingreso", concept: "Anticipo", category: advance, client: "Ana Pérez", approve: undefined });
const post = (person: Person, url: string, body: object = {}) => app.request("POST", url, { token: person.token, body });
const ok = async (person: Person, url: string, body: object = {}) => {
  const r = await post(person, url, body);
  assert.ok(r.status < 300, `${url}: ${r.text}`);
  return r.json as unknown as { id: number };
};
const register = (body: object) => ok(a, "/movimientos/registrar", body);
const close = (person: Person, month: string, company = kormos) => post(person, "/cierres/cerrar", { company, month });
const month = (m: string, company: number | null = kormos) => report.buildReport(app.payload, { kind: "mes", ...monthDays(m) }, company);
const upload = async (person: Person, text: string) => {
  const data = new FormData();
  data.set("file", new File([`%PDF-1.4\n% ${text}\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\nstartxref\n0\n%%EOF`], "recibo.pdf", { type: "application/pdf" }));
  const r = await app.request("POST", "/documentos", { token: person.token, body: data });
  assert.equal(r.status, 201, r.text);
  return (r.json.doc as { id: number }).id;
};

describe("cerrar un mes", () => {
  let january: number, shared: number;

  test("solo un propietario, en orden, con el mes terminado y los gastos aprobados", async () => {
    await register(income(`${JAN}-05`, 500000));
    january = (await register(expense(`${JAN}-10`, 120000))).id;
    // Lo pagó Kormos y la mitad es de Arpad
    shared = (await register(expense(`${JAN}-12`, 60000, { splits: [{ company: kormos, project: null, amount: 30000 }, { company: arpad, project: null, amount: 30000 }] }))).id;
    const waiting = (await register(expense(`${JAN}-31`, 1000, { approve: false }))).id;
    for (const p of [admin, staff]) assert.equal((await close(p, JAN)).status, 403);
    assert.equal((await app.request("POST", "/cierres/cerrar", { body: { company: kormos, month: JAN } })).status, 401);
    const early = await close(a, FEB);
    assert.equal(early.status, 409);
    assert.match(errorOf(early)!.message, /primero enero de 2026/);
    assert.match(errorOf(await close(a, JAN))!.message, /por aprobar/);
    await ok(b, `/movimientos/${waiting}/aprobar`);
    assert.equal((await close(a, "2026-13")).status, 400);

    const closed = await ok(a, "/cierres/cerrar", { company: kormos, month: JAN });
    const doc = await app.payload.findByID({ collection: "cierres", id: closed.id, depth: 1 });
    assert.deepEqual([doc.income, doc.expense, doc.result], [500000, 151000, 349000]);
    assert.ok(typeof doc.pdf === "object");
    assert.match(fs.readFileSync(path.join(FILES, doc.pdf.filename!)).toString("latin1"), /^%PDF/);
    assert.equal((await close(b, JAN)).status, 409);
  });

  test("ya no entra nada con esa fecha, y lo demás sigue igual", async () => {
    const before = (await app.payload.count({ collection: "movimientos" })).totalDocs;
    const r = await post(a, "/movimientos/registrar", expense(`${JAN}-20`));
    assert.equal(r.status, 409);
    assert.match(errorOf(r)!.message, /Kormos.* ya cerró enero de 2026/);
    // Arpad no ha cerrado, pero este gasto toca a Kormos
    const mixed = expense(`${JAN}-20`, 2000, { company: arpad, splits: [{ company: kormos, project: null, amount: 1000 }, { company: arpad, project: null, amount: 1000 }] });
    assert.equal((await post(a, "/movimientos/registrar", mixed)).status, 409);
    assert.equal((await app.payload.count({ collection: "movimientos" })).totalDocs, before);
    await register(expense(`${JAN}-20`, 5000, { company: arpad, splits: [{ company: arpad, project: null, amount: 5000 }] }));
    await register(expense(`${FEB}-01`, 7000));
  });

  test("anular algo de un mes cerrado lo resta hoy, y el mes queda como estaba", async () => {
    const [before, now] = [await month(JAN), await month(DAY.slice(0, 7))];
    const balance = async () => (await queries.accountBalances(app.payload)).find((x) => x.account === bank)!.native;
    const money = await balance();
    await ok(b, `/movimientos/${january}/anular`, { reason: "Se devolvió" });
    const [after, later] = [await month(JAN), await month(DAY.slice(0, 7))];
    assert.deepEqual(after.totals, before.totals);
    assert.deepEqual(after.accounts, before.accounts);
    assert.equal(later.totals.expense, now.totals.expense - 120000);
    assert.equal(await balance(), money + 120000);
    // Las filas del Excel suman lo mismo que los totales, en los dos meses
    for (const r of [after, later]) assert.equal(r.lines.results.filter((e) => e.kind === "gasto").reduce((t, e) => t + e.amount, 0), r.totals.expense);
    assert.match(later.lines.results.find((e) => e.movement === january)!.concept, /^Anulación de: Madera/);
    assert.equal(later.withoutReceipt, now.withoutReceipt);
  });

  test("corregir pide una fecha abierta y deja la diferencia en el mes actual", async () => {
    const before = await month(JAN);
    const fixed = expense(`${JAN}-12`, 60000, { reason: "Era menos" });
    assert.equal((await post(a, `/movimientos/${shared}/corregir`, fixed)).status, 409);
    // No quedó a medias: el original sigue vigente
    assert.equal((await app.payload.findByID({ collection: "movimientos", id: shared })).state, "aprobado");
    await ok(a, `/movimientos/${shared}/corregir`, { ...fixed, date: DAY, clientKey: crypto.randomUUID() });
    assert.deepEqual((await month(JAN)).totals, before.totals);
    assert.deepEqual((await month(JAN, null)).debts, [{ creditor: before.company!.name, debtor: (await month(JAN, arpad)).company!.name, amount: 30000 }]);
    assert.equal((await queries.companyDebts(app.payload)).length, 0);
  });

  test("anulado y corregido en un mes abierto no deja rastro en los reportes", async () => {
    const before = await month(FEB);
    const { id } = await register(expense(`${FEB}-15`, 9000));
    await ok(a, `/movimientos/${id}/anular`, { reason: "Repetido" });
    const after = await month(FEB);
    assert.deepEqual([after.totals, after.lines.results.length, after.lines.cash.length], [before.totals, before.lines.results.length, before.lines.cash.length]);
  });

  test("cerrar mientras se registra: o entra antes del cierre, o no entra", async () => {
    const results = await Promise.all([close(a, FEB), ...[1, 2, 3, 4].map((n) => post(b, "/movimientos/registrar", expense(`${FEB}-20`, n * 100)))]);
    assert.equal(results[0].status, 201, results[0].text);
    for (const r of results.slice(1)) assert.ok([201, 409].includes(r.status), r.text);
    const doc = await app.payload.findByID({ collection: "cierres", id: results[0].json.id as number });
    assert.equal(doc.expense, (await month(FEB)).totals.expense);
  });

  test("reabrir: el último primero, con motivo, y se vuelve a cerrar", async () => {
    const list = (await app.payload.find({ collection: "cierres", where: { company: { equals: kormos } }, sort: "month" })).docs;
    const [jan, feb] = list;
    assert.equal((await post(a, `/cierres/${jan.id}/reabrir`, { reason: "Falta algo" })).status, 409);
    assert.equal((await post(a, `/cierres/${feb.id}/reabrir`, {})).status, 400);
    assert.equal((await post(admin, `/cierres/${feb.id}/reabrir`, { reason: "Falta algo" })).status, 403);
    await ok(b, `/cierres/${feb.id}/reabrir`, { reason: "Faltaba una factura" });
    assert.equal((await post(b, `/cierres/${feb.id}/reabrir`, { reason: "Otra vez" })).status, 409);
    await register(expense(`${FEB}-28`, 3300));
    const again = await ok(a, "/cierres/cerrar", { company: kormos, month: FEB });
    assert.notEqual(again.id, feb.id);
    const [old, fresh] = await Promise.all([feb.id, again.id].map((id) => app.payload.findByID({ collection: "cierres", id, depth: 0 })));
    assert.deepEqual([old.state, old.reopenReason, fresh.expense - old.expense], ["reabierto", "Faltaba una factura", 3300]);
    assert.notEqual(old.pdf, fresh.pdf);
  });

  test("un mes que no ha terminado no se cierra", async () => {
    for (let m = MAR; m < DAY.slice(0, 7); m = monthAfter(m)) assert.equal((await close(a, m)).status, 201, m);
    const r = await close(a, DAY.slice(0, 7));
    assert.match(errorOf(r)!.message, /no ha terminado/);
  });

  test("la base tampoco deja escribir en un mes cerrado ni cambiar un cierre", async () => {
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    try {
      await assert.rejects(db.query(`INSERT INTO libro (key, movement_id, kind, book, date, company_id, amount) SELECT 'x:1', movement_id, kind, book, date, company_id, amount FROM libro WHERE company_id=${kormos} AND date < '2026-02-01' LIMIT 1`), /cerrado/);
      for (const q of ["DELETE FROM cierres", "TRUNCATE cierres CASCADE", "UPDATE cierres SET expense=1", "UPDATE cierres SET state='cerrado' WHERE state='reabierto'"]) await assert.rejects(db.query(q), /no se borran|no se cambia/, q);
    } finally {
      await db.end();
    }
    for (const [method, url] of [["POST", "/cierres"], ["DELETE", "/cierres/1"], ["PATCH", "/cierres/1"], ["POST", "/conciliaciones"]]) assert.equal((await app.request(method, url, { token: a.token, body: { month: JAN } })).status, 403, url);
    for (const slug of ["cierres", "conciliaciones"]) assert.equal((await app.request("GET", `/${slug}`, { token: staff.token })).status, 403, slug);
  });
});

describe("conciliar", () => {
  const today = { from: DAY, to: DAY };
  const line = async (account: number, movement: number) => (await reconcile.accountLines(app.payload, account, today)).find((l) => l.movement === movement);
  const mark = (person: Person, body: object) => post(person, "/finanzas/conciliar", body);

  test("un gasto repartido es un solo cargo, y una transferencia se marca en cada cuenta", async () => {
    const split = (await register(expense(DAY, 5000, { splits: [{ company: kormos, project: null, amount: 2000 }, { company: arpad, project: null, amount: 3000 }] }))).id;
    assert.equal((await line(bank, split))!.native, -5000);
    const move = (await register({ kind: "transferencia", date: DAY, amount: 4000, account: bank, toAccount: other, company: kormos, clientKey: crypto.randomUUID() })).id;
    // Dos toques a la vez no la marcan dos veces ni fallan a medias
    await Promise.all([1, 2].map(() => mark(a, { account: bank, movements: [move, split], checked: true })));
    assert.equal((await app.payload.count({ collection: "conciliaciones", where: { movement: { equals: move } } })).totalDocs, 1);
    assert.deepEqual([(await line(bank, move))!.checkedBy, (await line(other, move))!.checkedBy], ["direccion", null]);
    assert.equal((await mark(admin, { account: bank, movements: [move], checked: false })).status, 200);
    assert.equal((await line(bank, move))!.checkedBy, null);
  });

  test("no se marca lo que no pasó por esa cuenta, y el personal no concilia", async () => {
    const { id } = await register(expense(DAY, 100));
    assert.equal((await mark(a, { account: other, movements: [id], checked: true })).status, 400);
    assert.equal((await mark(a, { account: bank, movements: [], checked: true })).status, 400);
    assert.equal((await mark(staff, { account: bank, movements: [id], checked: true })).status, 403);
  });
});

describe("archivos para el contador", () => {
  const get = (person: Person | null, query: string) => app.request("GET", `/finanzas/contador?${query}`, { token: person?.token });

  test("trae los datos, el PDF guardado y cada recibo con el número de su fila", async () => {
    const m = DAY.slice(0, 7);
    const { id } = await register(expense(DAY, 118000, { supplier: "Ferretería Ñoño / Hijos", supplierDocument: "B0100000009", tax: 18000, method: "transferencia", documents: [await upload(a, "uno"), await upload(a, "dos")] }));
    const lost = await upload(a, "perdido");
    await register(expense(DAY, 100, { concept: "Con archivo perdido", documents: [lost] }));
    fs.rmSync(path.join(FILES, (await app.payload.findByID({ collection: "documentos", id: lost })).filename!));
    const r = await get(admin, `empresa=${kormos}&mes=${m}`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition")!, /^attachment; filename="Contador [\w .-]+\.zip"$/);
    assert.match(r.headers.get("cache-control")!, /no-store/);
    const files = unzipSync(new Uint8Array(await r.response.arrayBuffer()));
    const names = Object.keys(files);
    for (const n of [1, 2]) assert.match(strFromU8(files[`Recibos/${DAY} ${id}-${n} Ferreteria Nono Hijos.pdf`], true), /^%PDF/);
    assert.match(strFromU8(files["LEER - archivos que faltan.txt"]), /Con archivo perdido/);
    assert.ok(names.some((n) => /^Reporte .*\.pdf$/.test(n)) && names.some((n) => /^Reporte .*\.xlsx$/.test(n)));
    const sheet = strFromU8(unzipSync(files[`Para el contador ${m}.xlsx`])["xl/worksheets/sheet1.xml"]);
    for (const text of ["Ferretería Ñoño / Hijos", "B0100000009", "Transferencia", "<v>1180.00</v>", "<v>180.00</v>"]) assert.ok(sheet.includes(text), text);
  });

  test("con el mes cerrado lleva el PDF de ese día", async () => {
    const doc = (await app.payload.find({ collection: "cierres", where: { month: { equals: JAN }, company: { equals: kormos } }, depth: 1 })).docs[0];
    const files = unzipSync(new Uint8Array(await (await get(a, `empresa=${kormos}&mes=${JAN}`)).response.arrayBuffer()));
    const name = Object.keys(files).find((n) => /^Reporte .*\.pdf$/.test(n))!;
    assert.deepEqual(Buffer.from(files[name]), fs.readFileSync(path.join(FILES, (doc.pdf as { filename: string }).filename)));
  });

  test("pide empresa y mes, y permiso", async () => {
    for (const q of ["", `empresa=${kormos}`, `empresa=${kormos}&mes=2025-12`, `empresa=${kormos}&mes=2099-01`]) assert.equal((await get(a, q)).status, 400, q);
    assert.equal((await get(staff, `empresa=${kormos}&mes=${JAN}`)).status, 403);
    assert.equal((await get(null, `empresa=${kormos}&mes=${JAN}`)).status, 401);
  });
});

function monthAfter(m: string) {
  const [year, n] = m.split("-").map(Number);
  return new Date(Date.UTC(year, n, 1)).toISOString().slice(0, 7);
}
