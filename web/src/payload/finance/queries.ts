import { and, eq, gte, isNotNull, lte, sql, type SQL } from "@payloadcms/db-postgres/drizzle";
import type { AnyPgColumn, PgTable } from "@payloadcms/db-postgres/drizzle/pg-core";
import type { Payload } from "payload";
import { statusOf, type Status } from "./billing";
import { dbToDay, monthRange, today } from "./days";
import type { Book, Kind } from "./ledger";
import type { Currency } from "./money";

// Todo sale de sumar el libro en la base: ninguna pantalla guarda ni ajusta un total.

type Column = "book" | "kind" | "date" | "company" | "counterparty" | "account" | "project" | "category" | "amount" | "native" | "currency";
type LedgerTable = PgTable & Record<Column, AnyPgColumn>;

export type Filter = { company?: number | null; month?: string | null };

async function sums<K extends Column>(payload: Payload, keys: K[], where: (t: LedgerTable) => (SQL | undefined)[]) {
  const db = payload.db as unknown as { drizzle: { select: (fields: object) => { from: (t: LedgerTable) => { where: (w?: SQL) => { groupBy: (...c: AnyPgColumn[]) => Promise<Record<string, unknown>[]> } } } }; tables: Record<string, LedgerTable> };
  const t = db.tables.libro;
  const fields = Object.fromEntries(keys.map((k) => [k, t[k]]));
  const rows = await db.drizzle
    .select({ ...fields, total: sql`coalesce(sum(${t.amount}), 0)`, native: sql`coalesce(sum(${t.native}), 0)` })
    .from(t)
    .where(and(...where(t)))
    .groupBy(...keys.map((k) => t[k]));
  // La base devuelve las sumas como texto
  return rows.map((r) => ({ ...r, total: Number(r.total), native: Number(r.native) })) as unknown as ({ [P in K]: unknown } & { total: number; native: number })[];
}

const inPeriod = (t: LedgerTable, { company, month }: Filter) => {
  const range = month ? monthRange(month) : null;
  return [company ? eq(t.company, company) : undefined, range ? gte(t.date, range.from.toISOString()) : undefined, range ? lte(t.date, range.to.toISOString()) : undefined];
};
const inBook = (t: LedgerTable, book: Book) => eq(t.book, book);

export type AccountBalance = { account: number; currency: Currency; native: number; base: number };
/** Balance de cada cuenta desde el inicio (o la parte de una empresa dentro de ella). */
export async function accountBalances(payload: Payload, company?: number | null): Promise<AccountBalance[]> {
  const rows = await sums(payload, ["account", "currency"], (t) => [inBook(t, "caja"), company ? eq(t.company, company) : undefined]);
  return rows.map((r) => ({ account: r.account as number, currency: r.currency as Currency, native: r.native, base: r.total }));
}

export type Totals = { income: number; expense: number; result: number; contributed: number; withdrawn: number };
/** Lo ingresado, lo gastado y lo de los propietarios, por separado. */
export async function totals(payload: Payload, filter: Filter): Promise<Totals> {
  const rows = await sums(payload, ["book", "kind"], (t) => inPeriod(t, filter));
  const of = (book: Book, kind: Kind) => rows.find((r) => r.book === book && r.kind === kind)?.total ?? 0;
  const income = 0 - of("resultado", "ingreso");
  const expense = of("resultado", "gasto");
  return { income, expense, result: income - expense, contributed: 0 - of("socios", "aporte"), withdrawn: of("socios", "retiro") };
}

/** Gastos del periodo por categoría, de mayor a menor. */
export async function expensesByCategory(payload: Payload, filter: Filter) {
  const rows = await sums(payload, ["category"], (t) => [inBook(t, "resultado"), eq(t.kind, "gasto"), ...inPeriod(t, filter)]);
  return rows.map((r) => ({ category: r.category as number, total: r.total })).filter((r) => r.total !== 0).sort((a, b) => b.total - a.total);
}

/** Ingresos y gastos de cada proyecto desde el inicio. */
export async function projectTotals(payload: Payload, company?: number | null) {
  const rows = await sums(payload, ["project", "kind"], (t) => [inBook(t, "resultado"), isNotNull(t.project), company ? eq(t.company, company) : undefined]);
  const projects = new Map<number, { income: number; expense: number }>();
  for (const r of rows) {
    const p = projects.get(r.project as number) ?? { income: 0, expense: 0 };
    if (r.kind === "ingreso") p.income -= r.total;
    else p.expense += r.total;
    projects.set(r.project as number, p);
  }
  return projects;
}

export type Debt = { creditor: number; debtor: number; amount: number };
/** Quién le debe a quién hoy. Cada deuda está en las dos empresas: se cuenta una vez. */
export async function companyDebts(payload: Payload, company?: number | null): Promise<Debt[]> {
  const rows = await sums(payload, ["company", "counterparty"], (t) => [inBook(t, "entre-empresas")]);
  return rows
    .filter((r) => r.total > 0 && (!company || r.company === company || r.counterparty === company))
    .map((r) => ({ creditor: r.company as number, debtor: r.counterparty as number, amount: r.total }));
}

export type Receivable = { id: number; number: string; concept: string; client: string; company: number; project: number | null; date: string; due: string | null; currency: Currency; total: number; paid: number; left: number; depositPercent: number | null; status: Status };
/** Facturas emitidas con lo cobrado de cada una, sumado de sus ingresos vigentes. */
export async function receivables(payload: Payload, { company, id, client }: { company?: number | null; id?: number; client?: number } = {}): Promise<Receivable[]> {
  const db = payload.db as unknown as { drizzle: { execute: (q: SQL) => Promise<{ rows: Record<string, unknown>[] }> } };
  const { rows } = await db.drizzle.execute(sql`
    SELECT f."id", f."number", f."concept", f."client_name", f."company_id", f."project_id", f."date", f."due_date", f."currency", f."total", f."deposit_percent", coalesce(p."paid", 0) AS "paid"
    FROM "facturas" f
    LEFT JOIN (SELECT "invoice_id", sum("applied") AS "paid" FROM "movimientos" WHERE "invoice_id" IS NOT NULL AND "state" <> 'anulado' GROUP BY "invoice_id") p ON p."invoice_id" = f."id"
    WHERE f."state" = 'emitida'
      ${company ? sql`AND f."company_id" = ${company}` : sql``} ${id ? sql`AND f."id" = ${id}` : sql``} ${client ? sql`AND f."client_id" = ${client}` : sql``}
    ORDER BY coalesce(f."due_date", f."date"), f."id"`);
  const now = today();
  return rows.map((r) => {
    const [total, paid] = [Number(r.total), Number(r.paid)];
    const due = r.due_date ? dbToDay(r.due_date as string) : null;
    return {
      id: r.id as number,
      number: String(r.number),
      concept: String(r.concept),
      client: String(r.client_name ?? ""),
      company: r.company_id as number,
      project: (r.project_id as number) ?? null,
      date: dbToDay(r.date as string),
      due,
      currency: r.currency as Currency,
      total,
      paid,
      left: total - paid,
      depositPercent: r.deposit_percent == null ? null : Number(r.deposit_percent),
      status: statusOf({ state: "emitida", total, paid, dueDay: due }, now),
    };
  });
}

/** Lo pendiente, separado por moneda: pesos y dólares no se suman sin una tasa. */
export const pendingByCurrency = (list: Receivable[]) =>
  (["DOP", "USD"] as const).map((currency) => ({ currency, amount: list.filter((r) => r.currency === currency).reduce((sum, r) => sum + r.left, 0) })).filter((x) => x.amount > 0);
