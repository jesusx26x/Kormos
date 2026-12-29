import { and, eq, gte, isNotNull, lt, lte, sql, type SQL } from "@payloadcms/db-postgres/drizzle";
import type { AnyPgColumn, PgTable } from "@payloadcms/db-postgres/drizzle/pg-core";
import type { Payload } from "payload";
import { statusOf, type Status } from "./billing";
import { dayToDb, dbToDay, today } from "./days";
import type { Book, Kind } from "./ledger";
import { BASE, toBase, type Currency } from "./money";
import type { Bucket } from "./period";

// Todo sale de sumar el libro en la base: ninguna pantalla guarda ni ajusta un total.

type Column = "book" | "kind" | "date" | "company" | "counterparty" | "account" | "project" | "category" | "amount" | "native" | "currency" | "movement";
type LedgerTable = PgTable & Record<Column, AnyPgColumn>;

/** Días del calendario, con el primero y el último incluidos. */
export type Filter = { company?: number | null; from?: string; to?: string };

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

const inPeriod = (t: LedgerTable, { company, from, to }: Filter) => [company ? eq(t.company, company) : undefined, from ? gte(t.date, dayToDb(from)) : undefined, to ? lte(t.date, dayToDb(to)) : undefined];
const inBook = (t: LedgerTable, book: Book) => eq(t.book, book);

export type AccountBalance = { account: number; currency: Currency; native: number; base: number };
/** Balance de cada cuenta desde el inicio (o la parte de una empresa dentro de ella). */
export async function accountBalances(payload: Payload, company?: number | null): Promise<AccountBalance[]> {
  const rows = await sums(payload, ["account", "currency"], (t) => [inBook(t, "caja"), company ? eq(t.company, company) : undefined]);
  return rows.map((r) => ({ account: r.account as number, currency: r.currency as Currency, native: r.native, base: r.total }));
}

export type AccountActivity = { account: number; currency: Currency; opening: number; entered: number; left: number; closing: number };
/** Lo que había en cada cuenta al empezar, lo que entró, lo que salió y lo que quedó, en su moneda. */
export async function accountActivity(payload: Payload, { company, from, to }: { company?: number | null; from: string; to: string }): Promise<AccountActivity[]> {
  const mine = (t: LedgerTable) => [inBook(t, "caja"), company ? eq(t.company, company) : undefined];
  const [before, during] = await Promise.all([
    sums(payload, ["account", "currency"], (t) => [...mine(t), lt(t.date, dayToDb(from))]),
    // Por movimiento: así una anulación se cancela con lo que anula, en vez de sumar como entrada y como salida
    sums(payload, ["account", "currency", "movement"], (t) => [...mine(t), ...inPeriod(t, { from, to })]),
  ]);
  const accounts = new Map<number, AccountActivity>();
  const of = (r: { account: unknown; currency: unknown }) => {
    const id = r.account as number;
    if (!accounts.has(id)) accounts.set(id, { account: id, currency: r.currency as Currency, opening: 0, entered: 0, left: 0, closing: 0 });
    return accounts.get(id)!;
  };
  for (const r of before) of(r).opening += r.native;
  for (const r of during) {
    if (r.native > 0) of(r).entered += r.native;
    else of(r).left -= r.native;
  }
  for (const a of accounts.values()) a.closing = a.opening + a.entered - a.left;
  return [...accounts.values()];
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

/** Gastos o ingresos del periodo por categoría, de mayor a menor. */
export async function byCategory(payload: Payload, kind: "gasto" | "ingreso", filter: Filter & { project?: number }) {
  const rows = await sums(payload, ["category"], (t) => [inBook(t, "resultado"), eq(t.kind, kind), filter.project ? eq(t.project, filter.project) : undefined, ...inPeriod(t, filter)]);
  return rows.map((r) => ({ category: r.category as number, total: kind === "gasto" ? r.total : 0 - r.total })).filter((r) => r.total !== 0).sort((a, b) => b.total - a.total);
}

/** Lo ingresado y lo gastado en cada tramo, para los gráficos. */
export async function series(payload: Payload, filter: { company?: number | null }, buckets: Bucket[]) {
  const rows = await sums(payload, ["date", "kind"], (t) => [inBook(t, "resultado"), ...inPeriod(t, { ...filter, from: buckets[0].from, to: buckets.at(-1)!.to })]);
  const days = rows.map((r) => ({ day: dbToDay(r.date as string), kind: r.kind, total: r.total }));
  return buckets.map((b) => {
    const inside = days.filter((d) => d.day >= b.from && d.day <= b.to);
    const of = (kind: Kind) => inside.filter((d) => d.kind === kind).reduce((sum, d) => sum + d.total, 0);
    return { label: b.label, title: b.title, income: 0 - of("ingreso"), expense: of("gasto") };
  });
}

/** Ingresos y gastos de cada proyecto, en el periodo o desde el inicio. */
export async function projectTotals(payload: Payload, filter: Filter = {}) {
  const rows = await sums(payload, ["project", "kind"], (t) => [inBook(t, "resultado"), isNotNull(t.project), ...inPeriod(t, filter)]);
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
/** Quién le debe a quién, hoy o al terminar un día. Cada deuda está en las dos empresas: se cuenta una vez. */
export async function companyDebts(payload: Payload, company?: number | null, to?: string): Promise<Debt[]> {
  const rows = await sums(payload, ["company", "counterparty"], (t) => [inBook(t, "entre-empresas"), ...inPeriod(t, { to })]);
  return rows
    .filter((r) => r.total > 0 && (!company || r.company === company || r.counterparty === company))
    .map((r) => ({ creditor: r.company as number, debtor: r.counterparty as number, amount: r.total }));
}

export type Receivable = { id: number; number: string; concept: string; client: string; company: number; project: number | null; date: string; due: string | null; currency: Currency; total: number; paid: number; left: number; depositPercent: number | null; status: Status };
/** Facturas emitidas con lo cobrado de cada una, sumado de sus ingresos vigentes. Con «to», como estaban al terminar ese día. */
export async function receivables(payload: Payload, { company, id, client, to }: { company?: number | null; id?: number; client?: number; to?: string } = {}): Promise<Receivable[]> {
  const db = payload.db as unknown as { drizzle: { execute: (q: SQL) => Promise<{ rows: Record<string, unknown>[] }> } };
  const { rows } = await db.drizzle.execute(sql`
    SELECT f."id", f."number", f."concept", f."client_name", f."company_id", f."project_id", f."date", f."due_date", f."currency", f."total", f."deposit_percent", coalesce(p."paid", 0) AS "paid"
    FROM "facturas" f
    LEFT JOIN (SELECT "invoice_id", sum("applied") AS "paid" FROM "movimientos" WHERE "invoice_id" IS NOT NULL AND "state" <> 'anulado' ${to ? sql`AND "date" <= ${dayToDb(to)}` : sql``} GROUP BY "invoice_id") p ON p."invoice_id" = f."id"
    WHERE f."state" = 'emitida'
      ${company ? sql`AND f."company_id" = ${company}` : sql``} ${id ? sql`AND f."id" = ${id}` : sql``} ${client ? sql`AND f."client_id" = ${client}` : sql``} ${to ? sql`AND f."date" <= ${dayToDb(to)}` : sql``}
    ORDER BY coalesce(f."due_date", f."date"), f."id"`);
  const now = to && to < today() ? to : today();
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

export type Payable = Omit<Receivable, "client" | "depositPercent"> & { supplier: string; supplierId: number; category: number; rate: number; hasDocument: boolean };
/** Cuentas por pagar vigentes con lo pagado de cada una, sumado de sus gastos vigentes. Con «to», como estaban al terminar ese día. */
export async function payables(payload: Payload, { company, supplier, project, to }: { company?: number | null; supplier?: number; project?: number; to?: string } = {}): Promise<Payable[]> {
  const db = payload.db as unknown as { drizzle: { execute: (q: SQL) => Promise<{ rows: Record<string, unknown>[] }> } };
  const { rows } = await db.drizzle.execute(sql`
    SELECT c."id", c."supplier_document", c."concept", c."supplier_id", s."name" AS "supplier", c."company_id", c."project_id", c."category_id", c."date", c."due_date", c."currency", c."rate", c."total", c."has_document", coalesce(p."paid", 0) AS "paid"
    FROM "cuentas_por_pagar" c
    JOIN "proveedores" s ON s."id" = c."supplier_id"
    LEFT JOIN (SELECT "payable_id", sum("applied") AS "paid" FROM "movimientos" WHERE "payable_id" IS NOT NULL AND "state" <> 'anulado' ${to ? sql`AND "date" <= ${dayToDb(to)}` : sql``} GROUP BY "payable_id") p ON p."payable_id" = c."id"
    WHERE c."state" = 'vigente'
      ${company ? sql`AND c."company_id" = ${company}` : sql``} ${supplier ? sql`AND c."supplier_id" = ${supplier}` : sql``} ${project ? sql`AND c."project_id" = ${project}` : sql``} ${to ? sql`AND c."date" <= ${dayToDb(to)}` : sql``}
    ORDER BY coalesce(c."due_date", c."date"), c."id"`);
  const now = to && to < today() ? to : today();
  return rows.map((r) => {
    const [total, paid] = [Number(r.total), Number(r.paid)];
    const due = r.due_date ? dbToDay(r.due_date as string) : null;
    return {
      id: r.id as number,
      number: String(r.supplier_document ?? ""),
      concept: String(r.concept),
      supplier: String(r.supplier),
      supplierId: r.supplier_id as number,
      company: r.company_id as number,
      project: (r.project_id as number) ?? null,
      category: r.category_id as number,
      date: dbToDay(r.date as string),
      due,
      currency: r.currency as Currency,
      rate: Number(r.rate),
      total,
      paid,
      left: total - paid,
      hasDocument: r.has_document === true,
      status: statusOf({ state: "emitida", total, paid, dueDay: due }, now),
    };
  });
}
/** Lo que falta por pagar, en pesos. Los dólares van a la tasa de cuando se registró la cuenta: es una estimación hasta que se pague. */
export const owedInBase = (list: Payable[]) => list.reduce((sum, p) => sum + (p.left <= 0 ? 0 : p.currency === BASE ? p.left : toBase(p.left, p.rate)), 0);

/** Lo comprado a un proveedor, en pesos, desde un día o desde el inicio. */
export async function supplierSpent(payload: Payload, supplier: number, from?: string): Promise<number> {
  const db = payload.db as unknown as { drizzle: { execute: (q: SQL) => Promise<{ rows: Record<string, unknown>[] }> } };
  const { rows } = await db.drizzle.execute(sql`
    SELECT coalesce(sum(l."amount"), 0) AS "total" FROM "libro" l JOIN "movimientos" m ON m."id" = l."movement_id"
    WHERE l."book" = 'resultado' AND m."supplier_id" = ${supplier} ${from ? sql`AND l."date" >= ${dayToDb(from)}` : sql``}`);
  return Number(rows[0].total);
}

/** Lo pendiente, separado por moneda: pesos y dólares no se suman sin una tasa. */
export const pendingByCurrency = (list: Pick<Receivable, "currency" | "left">[]) =>
  (["DOP", "USD"] as const).map((currency) => ({ currency, amount: list.filter((r) => r.currency === currency).reduce((sum, r) => sum + r.left, 0) })).filter((x) => x.amount > 0);

export type Entry = {
  id: number;
  movement: number;
  day: string;
  kind: Kind;
  concept: string;
  company: number;
  project: number | null;
  category: number | null;
  account: number | null;
  /** Centavos de peso, con el signo del libro */
  amount: number;
  /** Centavos en la moneda de la cuenta; solo en caja */
  native: number | null;
  currency: Currency | null;
  /** Resta un movimiento de un mes que ya estaba cerrado: por eso lleva otra fecha */
  reversal: boolean;
  /** Lo que dice el movimiento completo, en su moneda */
  original: { amount: number; currency: Currency; rate: number };
  who: string;
  document: string;
  reference: string;
  hasDocument: boolean;
  pending: boolean;
  registeredBy: string;
  approvedBy: string;
};
/** Las líneas del periodo, una a una. Suman lo mismo que los totales: vienen del mismo libro. */
export async function entries(payload: Payload, book: "caja" | "resultado", { company, account, from, to }: { company?: number | null; account?: number; from: string; to: string }): Promise<Entry[]> {
  const db = payload.db as unknown as { drizzle: { execute: (q: SQL) => Promise<{ rows: Record<string, unknown>[] }> } };
  // Lo anulado y su anulación se cancelan si llevan la misma fecha: se dejan fuera los dos.
  // Con fechas distintas (se anuló después de cerrar el mes) cada uno cuenta en el suyo.
  const { rows } = await db.drizzle.execute(sql`
    SELECT l."id", l."movement_id", l."date", l."kind", l."company_id", l."project_id", l."category_id", l."account_id", l."amount", l."native", l."currency", l."reversal",
      m."concept", m."amount" AS "m_amount", m."currency" AS "m_currency", m."rate", m."has_document", m."state", m."reference", m."registered_by_name", m."approved_by_name",
      coalesce(s."name", c."name", m."partner_name") AS "who", coalesce(m."supplier_document", m."receipt_number", f."number") AS "document"
    FROM "libro" l
    JOIN "movimientos" m ON m."id" = l."movement_id"
    LEFT JOIN "proveedores" s ON s."id" = m."supplier_id"
    LEFT JOIN "clientes" c ON c."id" = m."client_id"
    LEFT JOIN "facturas" f ON f."id" = m."invoice_id"
    WHERE l."book" = ${book} AND NOT EXISTS (SELECT 1 FROM "libro" x WHERE x."movement_id" = l."movement_id" AND x."date" = l."date" AND coalesce(x."reversal", false) <> coalesce(l."reversal", false)) AND l."date" >= ${dayToDb(from)} AND l."date" <= ${dayToDb(to)} ${company ? sql`AND l."company_id" = ${company}` : sql``} ${account ? sql`AND l."account_id" = ${account}` : sql``}
    ORDER BY l."date", l."movement_id", l."id"`);
  const text = (value: unknown) => (value == null ? "" : String(value));
  const id = (value: unknown) => (value == null ? null : Number(value));
  return rows.map((r) => ({
    id: Number(r.id),
    movement: Number(r.movement_id),
    day: dbToDay(r.date as string),
    kind: r.kind as Kind,
    concept: r.reversal === true ? `Anulación de: ${text(r.concept)}` : text(r.concept),
    company: Number(r.company_id),
    project: id(r.project_id),
    category: id(r.category_id),
    account: id(r.account_id),
    amount: Number(r.amount),
    native: id(r.native),
    currency: (r.currency as Currency) ?? null,
    reversal: r.reversal === true,
    original: { amount: Number(r.m_amount), currency: r.m_currency as Currency, rate: Number(r.rate) },
    who: text(r.who),
    document: text(r.document),
    reference: text(r.reference),
    hasDocument: r.has_document === true,
    pending: r.state === "por-aprobar",
    registeredBy: text(r.registered_by_name),
    approvedBy: text(r.approved_by_name),
  }));
}
