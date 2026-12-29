import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { startPayload } from "./entorno.mjs";
import { shortMoney, ticksFor } from "../src/payload/finance/chart.js";
import { addDays } from "../src/payload/finance/days.js";
import { bucketsOf, neighbor, periodFrom, periodOf, periodQuery, type Period } from "../src/payload/finance/period.js";
import { workbook } from "../src/payload/finance/xlsx.js";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;
type Report = Awaited<ReturnType<typeof import("../src/payload/finance/report.js").buildReport>>;

let app: App;
let report: typeof import("../src/payload/finance/report.js");
let queries: typeof import("../src/payload/finance/queries.js");
let a: Person, noCode: Person, staff: Person;
let kormos: number, arpad: number, aracena: number, bank: number, dollars: number, materials: number, deposit: number, project: number;

before(async () => {
  app = await startPayload("reportes");
  report = await import("../src/payload/finance/report.js");
  queries = await import("../src/payload/finance/queries.js");
  a = await app.user("direccion", "a@prueba.test");
  noCode = await app.user("administracion");
  staff = await app.user("personal");
  await app.payload.db.updateOne({ collection: "usuarios", id: a.doc.id, data: { email: a.email, twoStepEnabled: true }, req: undefined });
  const companies = (await app.payload.find({ collection: "empresas" })).docs;
  [kormos, arpad, aracena] = ["kormos", "arpad", "aracena"].map((brand) => companies.find((c) => c.brand === brand)!.id);
  const categories = (await app.payload.find({ collection: "categorias-finanzas", limit: 50 })).docs;
  materials = categories.find((c) => c.name === "Materiales")!.id;
  deposit = categories.find((c) => c.name === "Anticipo")!.id;
  const make = async (url: string, body: object) => ((await app.request("POST", url, { token: a.token, body })).json.doc as { id: number }).id;
  bank = await make("/cuentas", { name: "Banco", type: "banco", currency: "DOP" });
  dollars = await make("/cuentas", { name: "Dólares", type: "banco", currency: "USD" });
  project = await make("/proyectos-clientes", { name: "Cocina", company: kormos, status: "en-curso" });
});
after(async () => {
  for (const d of (await app.payload.find({ collection: "documentos", pagination: false })).docs) fs.rmSync(path.join(process.cwd(), "uploads/documentos", d.filename!), { force: true });
  await app.stop();
});

const post = async (url: string, body: object) => {
  const r = await app.request("POST", url, { token: a.token, body });
  assert.ok(r.status < 300, r.text);
  return r.json as unknown as { id: number };
};
const register = (body: object) => post("/movimientos/registrar", { account: bank, company: kormos, clientKey: crypto.randomUUID(), ...body });
const expense = (date: string, amount: number, extra: object = {}) => register({ kind: "gasto", date, amount, concept: "Madera", category: materials, splits: [{ company: kormos, project, amount }], ...extra });
const income = (date: string, amount: number, extra: object = {}) => register({ kind: "ingreso", date, amount, concept: "Anticipo", category: deposit, splits: [{ company: kormos, project, amount }], ...extra });
const march: Period = { kind: "mes", from: "2026-03-01", to: "2026-03-31" };
const add = <T,>(list: T[], of: (x: T) => number) => list.reduce((t, x) => t + of(x), 0);

describe("periodos", () => {
  test("la semana va de lunes a domingo y cruza de año", () => {
    assert.deepEqual(periodOf("semana", "2027-01-01"), { kind: "semana", from: "2026-12-28", to: "2027-01-03" });
    assert.deepEqual(periodOf("semana", "2027-01-03"), periodOf("semana", "2026-12-28"));
    assert.deepEqual(periodOf("mes", "2028-02-10"), { kind: "mes", from: "2028-02-01", to: "2028-02-29" });
  });
  test("las columnas del gráfico cubren cada día una sola vez", () => {
    const cases: Period[] = [...(["dia", "semana", "mes", "ano"] as const).map((k) => periodOf(k, "2028-02-29")), ...[["2026-01-01", "2026-02-15"], ["2026-01-07", "2026-07-09"], ["2026-01-15", "2027-03-02"]].map(([from, to]) => ({ kind: "rango" as const, from, to }))];
    for (const p of cases) {
      const buckets = bucketsOf(p);
      assert.equal(buckets[0].from, p.from);
      assert.equal(buckets.at(-1)!.to, p.to);
      buckets.slice(1).forEach((b, i) => assert.equal(b.from, addDays(buckets[i].to, 1)));
      assert.equal(new Set(buckets.map((b) => b.title)).size, buckets.length);
    }
    assert.equal(bucketsOf(periodOf("ano", "2027-05-05")).length, 12);
  });
  test("una dirección mal escrita no rompe la página ni se sale del registro", () => {
    assert.equal(periodFrom({}).kind, "mes");
    assert.deepEqual(periodFrom({ ver: "dia", fecha: "0001-01-01" }), { kind: "dia", from: "2026-01-01", to: "2026-01-01" });
    assert.deepEqual(periodFrom({ ver: "rango", desde: "2026-03-10", hasta: "2026-03-01" }), { kind: "rango", from: "2026-03-01", to: "2026-03-10" });
    assert.ok(bucketsOf(periodFrom({ ver: "rango", desde: "0001-01-01", hasta: "9999-12-31" })).length < 200);
    for (const p of [march, periodOf("semana", "2026-05-05")]) assert.deepEqual(periodFrom(periodQuery(p)), p);
    assert.equal(neighbor(periodOf("mes", "2026-01-15"), -1), null);
    assert.equal(neighbor(march, 1)!.from, "2026-04-01");
  });
  test("el eje llega siempre por encima del mayor", () => {
    for (const max of [1, 99, 12345, 100000, 987654321]) {
      const ticks = ticksFor(max);
      assert.ok(ticks.at(-1)! >= max && ticks.length <= 6, `${max}: ${ticks}`);
    }
    assert.deepEqual([shortMoney(0), shortMoney(5000000), shortMoney(125000000)], ["0", "50 mil", "1.25 M"]);
  });
});

describe("Excel", () => {
  test("montos exactos, fechas de verdad y ningún texto como fórmula", () => {
    const files = unzipSync(workbook([{ name: "Hoja: 1/2", widths: [10, 10, 10], rows: [['=HYPERLINK("x")', { cents: -1050 }, { day: "2027-01-01" }], [{ cents: 5 }, "a & <b>\u0001", { percent: 12.5 }]] }]));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
    assert.match(sheet, /<c r="A1" s="0" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK\(&quot;x&quot;\)<\/t>/);
    assert.ok(!sheet.includes("<f>"));
    assert.match(sheet, /<c r="B1" s="1"><v>-10\.50<\/v>/);
    assert.match(sheet, /<c r="C1" s="2"><v>46388<\/v>/);
    assert.match(sheet, /<c r="A2" s="1"><v>0\.05<\/v>/);
    assert.match(sheet, /a &amp; &lt;b&gt;<\/t>/);
    assert.match(strFromU8(files["xl/workbook.xml"]), /name="Hoja  1 2"/);
  });
});

describe("reportes", () => {
  let all: Report;
  before(async () => {
    await income("2026-02-27", 1000000);
    await income("2026-03-02", 10000001, { client: "Ana Pérez" });
    await expense("2026-03-31", 2500000);
    // Pagado por una, repartido entre las tres: 100.00 no se divide exacto
    await expense("2026-03-15", 10000, { concept: "Transporte", splits: [kormos, arpad, aracena].map((company, i) => ({ company, project: null, amount: [3334, 3333, 3333][i] })) });
    await income("2026-03-10", 100000, { account: dollars, rate: 58.25, company: arpad, splits: [{ company: arpad, project: null, amount: 100000 }] });
    await register({ kind: "aporte", date: "2026-03-05", amount: 700000, partner: a.doc.id });
    await register({ kind: "transferencia", date: "2026-03-20", account: bank, toAccount: dollars, amount: 582500, toAmount: 10000 });
    const wrong = await expense("2026-03-12", 999900, { concept: "Error" });
    await post(`/movimientos/${wrong.id}/anular`, { reason: "Repetido" });
    await expense("2026-04-01", 50000);
    all = await report.buildReport(app.payload, march, null);
  });

  test("los totales, las empresas, las categorías, el gráfico y el detalle dan lo mismo", async () => {
    assert.equal(all.totals.income, 10000001 + 5825000);
    assert.equal(all.totals.expense, 2510000);
    assert.equal(all.totals.contributed, 700000);
    for (const key of ["income", "expense"] as const) {
      const total = all.totals[key];
      assert.equal(add(all.companies, (c) => c[key]), total);
      assert.equal(add(all.series, (c) => c[key]), total);
      assert.equal(add(key === "income" ? all.incomes : all.expenses, (c) => c.total), total);
      assert.equal(Math.abs(add(all.lines.results.filter((e) => (e.kind === "ingreso") === (key === "income")), (e) => e.amount)), total);
    }
    assert.ok(!all.lines.results.some((e) => e.concept === "Error"));
    assert.equal(all.unapproved.count, 2);
    assert.equal(all.withoutReceipt, 2);
  });

  test("lo que queda en cada cuenta es lo que había, más lo que entró, menos lo que salió", async () => {
    const of = (r: Report, id: number) => r.accounts.find((x) => x.id === id)!;
    assert.deepEqual(of(all, bank), { id: bank, name: "Banco", currency: "DOP", opening: 1000000, entered: 10700001, left: 3092500, closing: 8607501 });
    assert.deepEqual(of(all, dollars), { id: dollars, name: "Dólares", currency: "USD", opening: 0, entered: 110000, left: 0, closing: 110000 });
    for (const x of all.accounts) assert.equal(add(all.lines.cash.filter((e) => e.account === x.id), (e) => e.native!), x.closing - x.opening);
    // Abril empieza donde terminó marzo, y al día de hoy coincide con la caja
    const april = await report.buildReport(app.payload, periodOf("mes", "2026-04-01"), null);
    for (const x of all.accounts) assert.equal(of(april, x.id).opening, x.closing);
    const now = await queries.accountBalances(app.payload);
    const year = await report.buildReport(app.payload, { kind: "rango", from: "2026-01-01", to: "2026-12-31" }, null);
    for (const x of now) assert.equal(of(year, x.account).closing, x.native);
  });

  test("las tres empresas suman el consolidado, también en cada cuenta", async () => {
    const each = await Promise.all([kormos, arpad, aracena].map((id) => report.buildReport(app.payload, march, id)));
    for (const key of ["income", "expense", "result", "contributed", "withdrawn"] as const) assert.equal(add(each, (r) => r.totals[key]), all.totals[key]);
    for (const x of all.accounts) assert.equal(add(each, (r) => r.accounts.find((y) => y.id === x.id)?.closing ?? 0), x.closing);
    assert.deepEqual(each[1].debts.map((d) => d.amount), [3333]);
    assert.equal(each[0].companies.length, 1);
  });

  test("por cobrar dice lo que se debía entonces, no lo de hoy", async () => {
    const { id } = await post("/facturas/guardar", { company: kormos, client: "Ana Pérez", project, concept: "Cocina", currency: "DOP", date: "2026-03-20", lines: [{ description: "Cocina", quantity: 1, unitPrice: 5000000 }], clientKey: crypto.randomUUID() });
    await post(`/facturas/${id}/emitir`, {});
    await income("2026-05-04", 5000000, { invoice: id });
    const owed = async (month: string) => (await report.buildReport(app.payload, periodOf("mes", month), kormos)).owed.map((f) => f.left);
    assert.deepEqual([await owed("2026-02-01"), await owed("2026-03-01"), await owed("2026-05-01")], [[], [5000000], []]);
  });

  test("se descarga en PDF y Excel con los mismos totales, y solo quien maneja las finanzas", async () => {
    const url = (format: string, extra = "") => `/finanzas/reporte?ver=mes&fecha=2026-03-01&formato=${format}${extra}`;
    assert.equal((await app.request("GET", url("pdf"))).status, 401);
    for (const p of [staff, noCode]) assert.equal((await app.request("GET", url("excel"), { token: p.token })).status, 403);

    const pdf = await app.request("GET", url("pdf", `&empresa=${kormos}`), { token: a.token });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.text.slice(0, 5), "%PDF-");
    assert.match(pdf.headers.get("content-disposition")!, /inline; filename="Reporte Kormos.* 2026-03\.pdf"/);
    assert.match(pdf.headers.get("cache-control")!, /no-store/);

    const excel = await app.request("GET", url("excel"), { token: a.token });
    const files = unzipSync(new Uint8Array(await excel.response.arrayBuffer()));
    assert.match(strFromU8(files["xl/worksheets/sheet1.xml"]), /Ingresos cobrados<\/t><\/is><\/c><c r="B4" s="1"><v>158250\.01<\/v>/);
    assert.match(strFromU8(files["xl/worksheets/sheet3.xml"]), /Total<\/t><\/is><\/c><c r="H\d+" s="8"><v>25100\.00<\/v>/);
  });

  test("un periodo vacío también se puede descargar", async () => {
    for (const format of ["pdf", "excel"]) assert.equal((await app.request("GET", `/finanzas/reporte?ver=ano&fecha=2026-01-01&empresa=${aracena}&formato=${format}`, { token: a.token })).status, 200);
    assert.equal((await app.request("GET", "/finanzas/reporte?ver=dia&fecha=2026-01-05", { token: a.token })).status, 200);
  });
});
