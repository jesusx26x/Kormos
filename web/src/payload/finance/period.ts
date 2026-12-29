import { addDays, dayToDb, financeStart, formatDay, formatMonth, isDay, shiftMonth, today } from "./days";

// Periodos de los reportes: días del calendario, con el primero y el último incluidos.

export const PERIODS = { dia: "Día", semana: "Semana", mes: "Mes", ano: "Año", rango: "Otras fechas" } as const;
export type PeriodKind = keyof typeof PERIODS;
export type Period = { kind: PeriodKind; from: string; to: string };
export type Bucket = { from: string; to: string; label: string; title: string };

export const isPeriodKind = (value: unknown): value is PeriodKind => typeof value === "string" && Object.hasOwn(PERIODS, value);
const lastOfMonth = (month: string) => addDays(`${shiftMonth(month, 1)}-01`, -1);
export const monthDays = (month: string) => ({ from: `${month}-01`, to: lastOfMonth(month) });

/** El periodo que contiene ese día. Las semanas van de lunes a domingo. */
export function periodOf(kind: Exclude<PeriodKind, "rango">, day: string): Period {
  if (kind === "dia") return { kind, from: day, to: day };
  if (kind === "semana") {
    const monday = addDays(day, -((new Date(dayToDb(day)).getUTCDay() + 6) % 7));
    return { kind, from: monday, to: addDays(monday, 6) };
  }
  if (kind === "mes") return { kind, ...monthDays(day.slice(0, 7)) };
  return { kind, from: `${day.slice(0, 4)}-01-01`, to: `${day.slice(0, 4)}-12-31` };
}

/** Hoy o, si todavía no empieza el registro, su primer día. */
export const lastDay = () => (today() < financeStart() ? financeStart() : today());

/** Lo que pide la dirección de la página. Si algo no vale, el mes en curso. Nunca antes del inicio ni después de hoy. */
export function periodFrom(query: Record<string, unknown>): Period {
  const [first, last] = [financeStart(), lastDay()];
  const day = (value: unknown, otherwise: string) => (!isDay(value) ? otherwise : value < first ? first : value > last ? last : value);
  const kind = isPeriodKind(query.ver) ? query.ver : "mes";
  if (kind !== "rango") return periodOf(kind, day(query.fecha, last));
  const to = day(query.hasta, last);
  const from = day(query.desde, day(`${to.slice(0, 7)}-01`, first));
  return from <= to ? { kind, from, to } : { kind, from: to, to: from };
}

/** El anterior o el siguiente, si ya hay registro. Un rango libre no tiene vecinos. */
export function neighbor(period: Period, by: 1 | -1): Period | null {
  if (period.kind === "rango") return null;
  const other = periodOf(period.kind, by === 1 ? addDays(period.to, 1) : addDays(period.from, -1));
  return other.to < financeStart() || other.from > lastDay() ? null : other;
}

/** Los mismos datos de vuelta a la dirección de la página. */
export const periodQuery = ({ kind, from, to }: Period): Record<string, string> => (kind === "rango" ? { ver: kind, desde: from, hasta: to } : { ver: kind, fecha: from });

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
export function periodTitle({ kind, from, to }: Period): string {
  if (kind === "dia" || from === to) return capital(formatDay(dayToDb(from)));
  if (kind === "mes") return capital(formatMonth(from.slice(0, 7)));
  if (kind === "ano") return `Año ${from.slice(0, 4)}`;
  return `Del ${formatDay(dayToDb(from))} al ${formatDay(dayToDb(to))}`;
}

const DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const shortMonth = (day: string) => MONTHS[Number(day.slice(5, 7)) - 1];

/** Las columnas del gráfico: por día hasta un mes, por semana hasta medio año, y por mes después. */
export function bucketsOf({ kind, from, to }: Period): Bucket[] {
  const buckets: Bucket[] = [];
  const length = Math.round((Date.parse(dayToDb(to)) - Date.parse(dayToDb(from))) / 86_400_000) + 1;
  if (length <= 31) {
    for (let d = from; d <= to; d = addDays(d, 1)) buckets.push({ from: d, to: d, label: kind === "semana" ? DAYS[new Date(dayToDb(d)).getUTCDay()] : String(Number(d.slice(8))), title: formatDay(dayToDb(d)) });
  } else if (length <= 184) {
    for (let d = from; d <= to; ) {
      const sunday = periodOf("semana", d).to;
      const end = sunday < to ? sunday : to;
      buckets.push({ from: d, to: end, label: `${Number(d.slice(8))} ${shortMonth(d)}`, title: periodTitle({ kind: "rango", from: d, to: end }) });
      d = addDays(end, 1);
    }
  } else {
    const manyYears = from.slice(0, 4) !== to.slice(0, 4);
    for (let d = from; d <= to; ) {
      const last = lastOfMonth(d.slice(0, 7));
      const end = last < to ? last : to;
      buckets.push({ from: d, to: end, label: `${shortMonth(d)}${manyYears ? ` ${d.slice(2, 4)}` : ""}`, title: capital(formatMonth(d.slice(0, 7))) });
      d = addDays(end, 1);
    }
  }
  return buckets;
}
