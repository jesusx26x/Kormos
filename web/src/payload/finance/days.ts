// Los movimientos llevan un día del calendario dominicano, no una hora. En la base
// se guarda al mediodía UTC: es el mismo día en Santo Domingo y en el servidor.

/** El registro real empieza este día, desde cero y sin saldos anteriores. */
const START = "2027-01-01";
/** En local y en el entorno de pruebas se puede practicar con fechas anteriores. */
const PRACTICE_START = "2026-01-01";
export const financeStart = () => (process.env.VERCEL_ENV === "production" ? START : PRACTICE_START);

const dominicanDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit" });

/** Hoy en República Dominicana: "2027-01-15". */
export const today = (now = new Date()) => dominicanDay.format(now);

export const isDay = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};
export const isMonth = (value: unknown): value is string => typeof value === "string" && isDay(`${value}-01`);

export const dayToDb = (day: string) => `${day}T12:00:00.000Z`;
export const dbToDay = (value: string | Date) => new Date(value).toISOString().slice(0, 10);

export function shiftMonth(month: string, by: number) {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}

const longDay = new Intl.DateTimeFormat("es-DO", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("es-DO", { month: "long", year: "numeric", timeZone: "UTC" });
export const formatDay = (value: string | Date) => longDay.format(new Date(value));
export const formatMonth = (month: string) => longMonth.format(new Date(`${month}-01T12:00:00.000Z`));
/** Días hábiles, de lunes a viernes. No descuenta feriados. */
export function addWorkdays(day: string, days: number): string {
  let date = day;
  for (let left = days; left > 0; ) {
    date = addDays(date, 1);
    if (![0, 6].includes(new Date(dayToDb(date)).getUTCDay())) left--;
  }
  return date;
}
export const addDays = (day: string, days: number) => dbToDay(new Date(Date.parse(dayToDb(day)) + days * 86_400_000));
