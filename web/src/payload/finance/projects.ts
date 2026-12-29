import type { Payload } from "payload";
import type { ProyectosCliente } from "@/payload-types";
import { daysBetween } from "./billing";
import { today } from "./days";
import { idOf } from "./input";
import { formatMoney } from "./money";
import { owedInBase, payables, pendingByCurrency, projectTotals, receivables, type Payable, type Receivable } from "./queries";
import { marginOf } from "./report";

export type ProjectFinances = {
  id: number;
  name: string;
  company: number;
  status: ProyectosCliente["status"];
  price: number | null;
  budget: number | null;
  /** Lo cobrado, en pesos */
  income: number;
  /** Lo ya pagado, y lo que se debe a proveedores: juntos son el costo. Al pagar una cuenta pasa de un lado al otro, sin contarse dos veces. */
  paid: number;
  owed: number;
  cost: number;
  /** Lo cobrado menos el costo */
  result: number;
  margin: number | null;
  /** Lo que quedaría al terminar: el precio menos el mayor entre el presupuesto y lo ya gastado */
  expected: number | null;
  expectedMargin: number | null;
  /** Parte del presupuesto ya usada, en porcentaje */
  used: number | null;
  receivables: Receivable[];
  payables: Payable[];
};

/** Las cuentas de cada proyecto desde que empezó. */
export async function projectFinances(payload: Payload, { company, id }: { company?: number | null; id?: number } = {}): Promise<ProjectFinances[]> {
  const [projects, totals, invoices, bills] = await Promise.all([
    payload.find({ collection: "proyectos-clientes", where: { ...(company ? { company: { equals: company } } : {}), ...(id ? { id: { equals: id } } : {}) }, sort: "name", pagination: false, depth: 0, overrideAccess: true }),
    projectTotals(payload, { company }),
    receivables(payload, { company }),
    payables(payload, { company, project: id }),
  ]);
  return projects.docs.map((p) => {
    const mine = bills.filter((b) => b.project === p.id);
    const { income, expense: paid } = totals.get(p.id) ?? { income: 0, expense: 0 };
    const owed = owedInBase(mine);
    const cost = paid + owed;
    const [price, budget] = [p.price ?? null, p.budget ?? null];
    const expected = price === null ? null : price - Math.max(budget ?? 0, cost);
    return {
      id: p.id,
      name: p.name,
      company: idOf(p.company)!,
      status: p.status,
      price,
      budget,
      income,
      paid,
      owed,
      cost,
      result: income - cost,
      margin: marginOf(income, income - cost),
      expected,
      expectedMargin: expected === null ? null : marginOf(price!, expected),
      used: budget ? Math.round((cost / budget) * 1000) / 10 : null,
      receivables: invoices.filter((r) => r.project === p.id),
      payables: mine,
    };
  });
}

export type Notice = { key: string; tone: "out" | "order"; text: string; href: string };
/** Con cuántos días se avisa que vence una cuenta, y desde qué parte del presupuesto. */
const SOON = 7;
const NEAR = 90;

const amount = (list: Pick<Receivable, "currency" | "left">[]) => pendingByCurrency(list).map((x) => formatMoney(x.amount, x.currency)).join(" + ");

/** Lo que pide atención hoy: primero lo que ya se pasó, después lo que está por pasar. */
export async function notices(payload: Payload, company: number | null): Promise<Notice[]> {
  const [projects, bills, invoices] = await Promise.all([projectFinances(payload, { company }), payables(payload, { company }), receivables(payload, { company })]);
  const query = company ? `empresa=${company}&` : "";
  const list: Notice[] = [];
  const add = (tone: Notice["tone"], key: string, text: string, href: string) => list.push({ tone, key, text, href: `/admin/finanzas/${href}` });
  const late = bills.filter((b) => b.status === "vencida");
  const soon = bills.filter((b) => b.left > 0 && b.due && b.status !== "vencida" && daysBetween(today(), b.due) <= SOON);
  const unpaid = invoices.filter((r) => r.status === "vencida");
  if (late.length) add("out", "pagar-vencidas", `${late.length === 1 ? "1 cuenta por pagar vencida" : `${late.length} cuentas por pagar vencidas`}: ${amount(late)}.`, `por-pagar?${query}ver=vencidas`);
  if (unpaid.length) add("out", "cobrar-vencidas", `${unpaid.length === 1 ? "1 factura por cobrar vencida" : `${unpaid.length} facturas por cobrar vencidas`}: ${amount(unpaid)}.`, `por-cobrar?${query}ver=vencidas`);
  for (const p of projects.filter((x) => x.status === "en-curso" || x.status === "en-pausa")) {
    const href = `proyecto?id=${p.id}`;
    if (p.price !== null && p.cost > p.price) add("out", `precio-${p.id}`, `${p.name} ya cuesta más que su precio, por ${formatMoney(p.cost - p.price)}.`, href);
    else if (p.budget !== null && p.cost > p.budget) add("out", `presupuesto-${p.id}`, `${p.name} se pasó de su presupuesto por ${formatMoney(p.cost - p.budget)}.`, href);
    else if (p.used !== null && p.used >= NEAR) add("order", `presupuesto-${p.id}`, `${p.name} ya usó el ${p.used} % de su presupuesto.`, href);
  }
  if (soon.length) add("order", "pagar-pronto", `${soon.length === 1 ? "1 cuenta por pagar vence" : `${soon.length} cuentas por pagar vencen`} en los próximos ${SOON} días: ${amount(soon)}.`, `por-pagar?${query}ver=pendientes`);
  return list.sort((a, b) => Number(a.tone === "order") - Number(b.tone === "order"));
}
