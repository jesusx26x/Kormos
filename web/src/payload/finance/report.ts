import type { Payload } from "payload";
import { today } from "./days";
import type { Currency } from "./money";
import { bucketsOf, periodTitle, type Period } from "./period";
import { accountActivity, byCategory, companyDebts, entries, payables, projectTotals, receivables, series, totals, type Entry, type Payable, type Receivable, type Totals } from "./queries";
import { issuer } from "./bills";
import type { Issuer } from "./pdf/render";

type Result = { income: number; expense: number; result: number; margin: number | null };
type Named = { id: number; name: string };

/** Un reporte ya calculado, con nombres. La pantalla, el PDF y el Excel muestran exactamente esto. */
export type Report = {
  /** null: las tres empresas juntas */
  company: (Named & { issuer: Issuer }) | null;
  period: Period;
  title: string;
  /** El periodo todavía no termina */
  open: boolean;
  totals: Totals & { margin: number | null };
  series: Awaited<ReturnType<typeof series>>;
  companies: (Named & Result & Pick<Totals, "contributed" | "withdrawn">)[];
  expenses: (Named & { total: number })[];
  incomes: (Named & { total: number })[];
  projects: (Named & Result & { company: string })[];
  accounts: (Named & { currency: Currency; opening: number; entered: number; left: number; closing: number })[];
  owed: (Receivable & { companyName: string; projectName: string })[];
  owing: (Payable & { companyName: string; projectName: string })[];
  debts: { creditor: string; debtor: string; amount: number }[];
  /** Ya cuentan como gasto; falta que un propietario los apruebe */
  unapproved: { count: number; amount: number };
  withoutReceipt: number;
  inDollars: boolean;
};
export type ReportLines = { results: NamedEntry[]; cash: NamedEntry[] };
export type NamedEntry = Entry & { companyName: string; projectName: string; categoryName: string; accountName: string };

/** Qué parte de lo cobrado queda, en porcentaje con dos decimales. */
export const marginOf = (income: number, result: number) => (income > 0 ? Math.round((result / income) * 10_000) / 100 : null);
const resultOf = (income: number, expense: number): Result => ({ income, expense, result: income - expense, margin: marginOf(income, income - expense) });

const catalogs = async (payload: Payload) => {
  const all = { pagination: false, depth: 0, overrideAccess: true } as const;
  const [companies, accounts, categories, projects] = await Promise.all([
    payload.find({ collection: "empresas", sort: "name", ...all }),
    payload.find({ collection: "cuentas", sort: "name", ...all }),
    payload.find({ collection: "categorias-finanzas", ...all }),
    payload.find({ collection: "proyectos-clientes", ...all }),
  ]);
  const names = (docs: Named[]) => new Map(docs.map((d) => [d.id, d.name]));
  return { companies: companies.docs, accounts: accounts.docs, projects: projects.docs, companyNames: names(companies.docs), accountNames: names(accounts.docs), categoryNames: names(categories.docs), projectNames: names(projects.docs) };
};

export async function buildReport(payload: Payload, period: Period, companyId: number | null): Promise<Report & { lines: ReportLines }> {
  const c = await catalogs(payload);
  const company = c.companies.find((x) => x.id === companyId) ?? null;
  const filter = { company: company?.id, from: period.from, to: period.to };
  const included = company ? [company] : c.companies;
  const [sum, columns, each, expenses, incomes, projects, activity, owed, owing, debts, results, cash] = await Promise.all([
    totals(payload, filter),
    series(payload, { company: company?.id }, bucketsOf(period)),
    Promise.all(included.map((x) => totals(payload, { ...filter, company: x.id }))),
    byCategory(payload, "gasto", filter),
    byCategory(payload, "ingreso", filter),
    projectTotals(payload, filter),
    accountActivity(payload, filter),
    receivables(payload, { company: company?.id, to: period.to }),
    payables(payload, { company: company?.id, to: period.to }),
    companyDebts(payload, company?.id, period.to),
    entries(payload, "resultado", filter),
    entries(payload, "caja", filter),
  ]);

  const name = (names: Map<number, string>, id: number | null) => (id === null ? "" : (names.get(id) ?? ""));
  const named = (e: Entry): NamedEntry => ({ ...e, companyName: name(c.companyNames, e.company), projectName: name(c.projectNames, e.project), categoryName: name(c.categoryNames, e.category), accountName: name(c.accountNames, e.account) });
  const costs = results.filter((e) => e.kind === "gasto");
  const waiting = costs.filter((e) => e.pending);

  return {
    company: company && { id: company.id, name: company.name, issuer: issuer(company) },
    period,
    title: periodTitle(period),
    open: period.to >= today(),
    totals: { ...sum, margin: marginOf(sum.income, sum.result) },
    series: columns,
    companies: included.map((x, i) => ({ id: x.id, name: x.name, ...resultOf(each[i].income, each[i].expense), contributed: each[i].contributed, withdrawn: each[i].withdrawn })),
    expenses: expenses.map((x) => ({ id: x.category, name: name(c.categoryNames, x.category), total: x.total })),
    incomes: incomes.map((x) => ({ id: x.category, name: name(c.categoryNames, x.category), total: x.total })),
    projects: [...projects]
      .map(([id, p]) => ({ id, name: name(c.projectNames, id), company: name(c.companyNames, Number(c.projects.find((x) => x.id === id)?.company) || null), ...resultOf(p.income, p.expense) }))
      .filter((p) => p.income !== 0 || p.expense !== 0)
      .sort((a, b) => b.expense + b.income - (a.expense + a.income)),
    accounts: c.accounts.flatMap((a) => {
      const x = activity.find((y) => y.account === a.id);
      return x && (x.opening || x.entered || x.left) ? [{ id: a.id, name: a.name, currency: x.currency, opening: x.opening, entered: x.entered, left: x.left, closing: x.closing }] : [];
    }),
    owed: owed.filter((r) => r.left > 0).map((r) => ({ ...r, companyName: name(c.companyNames, r.company), projectName: name(c.projectNames, r.project) })),
    owing: owing.filter((p) => p.left > 0).map((p) => ({ ...p, companyName: name(c.companyNames, p.company), projectName: name(c.projectNames, p.project) })),
    debts: debts.map((d) => ({ creditor: name(c.companyNames, d.creditor), debtor: name(c.companyNames, d.debtor), amount: d.amount })),
    unapproved: { count: new Set(waiting.map((e) => e.movement)).size, amount: waiting.reduce((t, e) => t + e.amount, 0) },
    withoutReceipt: new Set(costs.filter((e) => !e.hasDocument && !e.reversal).map((e) => e.movement)).size,
    inDollars: [...results, ...cash].some((e) => e.original.currency === "USD"),
    lines: { results: results.map(named), cash: cash.map(named) },
  };
}

/** "Reporte Kormos 2027-01.pdf" */
export function reportFileName({ company, period: { kind, from, to } }: Pick<Report, "company" | "period">, extension: string) {
  const when = kind === "mes" ? from.slice(0, 7) : kind === "ano" ? from.slice(0, 4) : from === to ? from : `${from} a ${to}`;
  const who = company ? company.name.normalize("NFD").replace(/[^\w .-]/g, "") : "todas las empresas";
  return `Reporte ${who} ${when}.${extension}`;
}
