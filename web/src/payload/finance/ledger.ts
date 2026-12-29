import { BASE, distribute, toBase, type Currency } from "./money";

/**
 * Las reglas del libro único. Cada operación se convierte en líneas que, para
 * cada empresa, suman cero: así ningún peso aparece ni se pierde. Los saldos,
 * el panel y los reportes se calculan siempre sumando estas líneas.
 *
 *  caja            dinero que entra (+) o sale (−) de una cuenta
 *  resultado       gastos (+) e ingresos (−)
 *  socios          retiros (+) y aportes (−): ni ingreso, ni gasto, ni ganancia
 *  entre-empresas  lo que otra empresa le debe (+) o lo que ella debe (−)
 */
export const BOOKS = ["caja", "resultado", "socios", "entre-empresas"] as const;
export type Book = (typeof BOOKS)[number];

export const KINDS = {
  gasto: { label: "Gasto", action: "Registrar gasto" },
  ingreso: { label: "Ingreso", action: "Registrar ingreso" },
  transferencia: { label: "Transferencia entre cuentas", action: "Mover dinero entre cuentas" },
  "entre-empresas": { label: "Pago entre empresas", action: "Registrar pago entre empresas" },
  aporte: { label: "Aporte de propietario", action: "Registrar aporte" },
  retiro: { label: "Retiro de propietario", action: "Registrar retiro" },
} as const;
export type Kind = keyof typeof KINDS;
export const isKind = (value: unknown): value is Kind => typeof value === "string" && Object.hasOwn(KINDS, value);

export type Split = { company: number; project: number | null; amount: number };
export type Operation = {
  kind: Kind;
  /** Centavos en la moneda de la cuenta de origen */
  amount: number;
  currency: Currency;
  /** Pesos por unidad; 1 cuando la moneda es el peso */
  rate: number;
  account: number;
  /** De qué empresa es el dinero que sale, o cuál lo recibe */
  company: number;
  category: number | null;
  /** Solo gastos e ingresos: a qué empresas y proyectos corresponde */
  splits: Split[];
  /** Solo transferencias y pagos entre empresas */
  toAccount?: number;
  toAmount?: number;
  toCurrency?: Currency;
  toCompany?: number;
};

export type Line = {
  book: Book;
  company: number;
  counterparty: number | null;
  account: number | null;
  project: number | null;
  category: number | null;
  /** Centavos de peso, con signo */
  amount: number;
  /** Centavos en la moneda de la cuenta (solo en caja) */
  native: number | null;
  currency: Currency | null;
};

const EMPTY = { counterparty: null, account: null, project: null, category: null, native: null, currency: null };
/** Evita el "-0" de JavaScript, que la base guarda distinto de 0 */
const negate = (n: number) => (n === 0 ? 0 : -n);

export function linesFor(op: Operation): Line[] {
  const cash = (company: number, account: number, currency: Currency, amount: number, native: number): Line => ({ ...EMPTY, book: "caja", company, account, amount, native, currency });
  const base = op.currency === BASE ? op.amount : toBase(op.amount, op.rate);

  switch (op.kind) {
    case "gasto":
    case "ingreso": {
      const sign = op.kind === "gasto" ? 1 : -1;
      const parts = distribute(base, op.splits.map((s) => s.amount));
      const lines: Line[] = [cash(op.company, op.account, op.currency, sign === 1 ? negate(base) : base, sign === 1 ? negate(op.amount) : op.amount)];
      const owed = new Map<number, number>();
      op.splits.forEach((s, i) => {
        lines.push({ ...EMPTY, book: "resultado", company: s.company, project: s.project, category: op.category, amount: sign * parts[i] });
        if (s.company !== op.company) owed.set(s.company, (owed.get(s.company) ?? 0) + sign * parts[i]);
      });
      // Una pagó (o cobró) por otra: queda como deuda entre ellas, no como gasto doble
      for (const [other, amount] of owed) {
        if (amount === 0) continue;
        lines.push({ ...EMPTY, book: "entre-empresas", company: op.company, counterparty: other, amount });
        lines.push({ ...EMPTY, book: "entre-empresas", company: other, counterparty: op.company, amount: negate(amount) });
      }
      return lines;
    }
    case "aporte":
      return [cash(op.company, op.account, op.currency, base, op.amount), { ...EMPTY, book: "socios", company: op.company, amount: negate(base) }];
    case "retiro":
      return [cash(op.company, op.account, op.currency, negate(base), negate(op.amount)), { ...EMPTY, book: "socios", company: op.company, amount: base }];
    case "transferencia":
    case "entre-empresas": {
      const toCurrency = op.toCurrency!;
      // Al cambiar de moneda, el lado en pesos manda: es el dinero que de verdad entró o salió
      const value = op.currency !== BASE && toCurrency === BASE ? op.toAmount! : base;
      const to = op.kind === "transferencia" ? op.company : op.toCompany!;
      const lines = [cash(op.company, op.account, op.currency, negate(value), negate(op.amount)), cash(to, op.toAccount!, toCurrency, value, op.toAmount!)];
      if (op.kind === "entre-empresas") {
        lines.push({ ...EMPTY, book: "entre-empresas", company: op.company, counterparty: to, amount: value });
        lines.push({ ...EMPTY, book: "entre-empresas", company: to, counterparty: op.company, amount: negate(value) });
      }
      return lines;
    }
  }
}

/** Anular no borra: escribe las mismas líneas al revés, y ambas quedan. */
export const reverse = (lines: Line[]): Line[] => lines.map((l) => ({ ...l, amount: negate(l.amount), native: l.native === null ? null : negate(l.native) }));

/** Última comprobación antes de escribir. Si falla hay un error en estas reglas, no en lo que digitó la persona. */
export function assertBalanced(lines: Line[]) {
  const totals = new Map<number, number>();
  for (const l of lines) {
    if (!Number.isSafeInteger(l.amount)) throw new Error("Una línea del libro no está en centavos enteros.");
    totals.set(l.company, (totals.get(l.company) ?? 0) + l.amount);
  }
  if ([...totals.values()].some((t) => t !== 0)) throw new Error("Las líneas del libro no cuadran.");
}
