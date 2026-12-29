import { KINDS } from "./ledger";
import { STATUSES } from "./billing";
import type { NamedEntry, Report, ReportLines } from "./report";
import { workbook, type Cell } from "./xlsx";

const head = (...names: string[]): Cell[] => names.map((n) => ({ head: n.replace("→", ""), right: n.endsWith("→") }));
const money = (cents: number, bold = false): Cell => ({ cents, bold });
const sum = (rows: NamedEntry[]) => rows.reduce((t, e) => t + e.amount, 0);
const invert = (n: number) => 0 - n;

/** El reporte en Excel: un resumen y, en otras hojas, cada línea que lo compone. */
export function reportWorkbook(r: Report & { lines: ReportLines }): Buffer {
  const who = r.company?.name ?? "Todas las empresas";
  const top = (title: string, extra = ""): Cell[][] => [[{ title }], [`${who}. ${r.title}.${r.open ? " El periodo no ha terminado." : ""}${extra}`], []];
  const incomes = r.lines.results.filter((e) => e.kind === "ingreso");
  const costs = r.lines.results.filter((e) => e.kind === "gasto");
  const section = (title: string, header: Cell[], rows: Cell[][]): Cell[][] => (rows.length ? [[], [{ bold: title }], header, ...rows] : []);

  return workbook([
    {
      name: "Resumen",
      widths: [44, 20, 20, 20, 20, 20],
      rows: [
        ...top("Reporte de finanzas", " Montos en RD$ salvo donde se indique."),
        ["Ingresos cobrados", money(r.totals.income)],
        ["Gastos", money(r.totals.expense)],
        [{ bold: "Resultado" }, money(r.totals.result, true)],
        ["Margen", { percent: r.totals.margin }],
        ["Aportes de propietarios", money(r.totals.contributed)],
        ["Retiros de propietarios", money(r.totals.withdrawn)],
        ...section("Por empresa", head("Empresa", "Ingresos→", "Gastos→", "Resultado→", "Margen→"), r.company ? [] : r.companies.map((c) => [c.name, money(c.income), money(c.expense), money(c.result), { percent: c.margin }])),
        ...section("Gastos por categoría", head("Categoría", "Total→"), r.expenses.map((c) => [c.name, money(c.total)])),
        ...section("Ingresos por categoría", head("Categoría", "Total→"), r.incomes.map((c) => [c.name, money(c.total)])),
        ...section("Cuentas, en su moneda", head("Cuenta", "Moneda", "Al empezar→", "Entró→", "Salió→", "Al terminar→"), r.accounts.map((a) => [a.name, a.currency === "USD" ? "US$" : "RD$", money(a.opening), money(a.entered), money(a.left), money(a.closing)])),
        ...section("Entre empresas, al terminar", head("Debe", "Le debe a", "Monto→"), r.debts.map((d) => [d.debtor, d.creditor, money(d.amount)])),
      ],
    },
    {
      name: "Ingresos",
      frozen: 4,
      widths: [13, 40, 26, 28, 24, 26, 18, 16, 12, 18],
      rows: [
        ...top("Ingresos cobrados"),
        head("Fecha", "Concepto", "Empresa", "Proyecto", "Categoría", "Cliente", "Documento", "Monto RD$→", "Movimiento", "Registró"),
        ...incomes.map((e): Cell[] => [{ day: e.day }, e.concept, e.companyName, e.projectName, e.categoryName, e.who, e.document, money(invert(e.amount)), { count: e.movement }, e.registeredBy]),
        [null, { bold: "Total" }, null, null, null, null, null, money(invert(sum(incomes)), true)],
      ],
    },
    {
      name: "Gastos",
      frozen: 4,
      widths: [13, 40, 26, 28, 24, 26, 18, 16, 12, 16, 12, 18, 18],
      rows: [
        ...top("Gastos"),
        head("Fecha", "Concepto", "Empresa", "Proyecto", "Categoría", "Proveedor", "Comprobante", "Monto RD$→", "Movimiento", "Estado", "Recibo", "Registró", "Aprobó"),
        ...costs.map((e): Cell[] => [{ day: e.day }, e.concept, e.companyName, e.projectName, e.categoryName, e.who, e.document, money(e.amount), { count: e.movement }, e.pending ? "Por aprobar" : "Aprobado", e.hasDocument ? "Sí" : "Falta", e.registeredBy, e.approvedBy]),
        [null, { bold: "Total" }, null, null, null, null, null, money(sum(costs), true)],
      ],
    },
    {
      name: "Cuentas",
      frozen: 4,
      widths: [13, 28, 26, 40, 26, 18, 10, 16, 16, 12],
      rows: [
        ...top("Lo que entró y salió de cada cuenta"),
        head("Fecha", "Cuenta", "Empresa", "Concepto", "Tipo", "Referencia", "Moneda", "Monto→", "En RD$→", "Movimiento"),
        ...r.lines.cash.map((e): Cell[] => [{ day: e.day }, e.accountName, e.companyName, e.concept, KINDS[e.kind].label, e.reference, e.currency === "USD" ? "US$" : "RD$", money(e.native ?? 0), money(e.amount), { count: e.movement }]),
      ],
    },
    {
      name: "Proyectos",
      frozen: 4,
      widths: [36, 28, 18, 18, 18, 12],
      rows: [...top("Proyectos con movimiento en el periodo"), head("Proyecto", "Empresa", "Ingresos→", "Gastos→", "Resultado→", "Margen→"), ...r.projects.map((p): Cell[] => [p.name, p.company, money(p.income), money(p.expense), money(p.result), { percent: p.margin }])],
    },
    {
      name: "Por cobrar",
      frozen: 4,
      widths: [18, 30, 36, 28, 28, 13, 13, 10, 16, 16, 16, 16],
      rows: [
        ...top("Facturas internas por cobrar, al terminar el periodo"),
        head("Número", "Cliente", "Concepto", "Empresa", "Proyecto", "Fecha", "Vence", "Moneda", "Total→", "Pagado→", "Pendiente→", "Estado"),
        ...r.owed.map((f): Cell[] => [f.number, f.client, f.concept, f.companyName, f.projectName, { day: f.date }, f.due ? { day: f.due } : null, f.currency === "USD" ? "US$" : "RD$", money(f.total), money(f.paid), money(f.left), STATUSES[f.status].label]),
      ],
    },
    {
      name: "Por pagar",
      frozen: 4,
      widths: [30, 36, 28, 28, 18, 13, 13, 10, 16, 16, 16, 16],
      rows: [
        ...top("Cuentas por pagar, al terminar el periodo"),
        head("Proveedor", "Concepto", "Empresa", "Proyecto", "Comprobante", "Fecha", "Vence", "Moneda", "Total→", "Pagado→", "Pendiente→", "Estado"),
        ...r.owing.map((p): Cell[] => [p.supplier, p.concept, p.companyName, p.projectName, p.number, { day: p.date }, p.due ? { day: p.due } : null, p.currency === "USD" ? "US$" : "RD$", money(p.total), money(p.paid), money(p.left), STATUSES[p.status].label]),
      ],
    },
  ]);
}
