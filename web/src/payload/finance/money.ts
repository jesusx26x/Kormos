// Sin dependencias de servidor: lo usan también las pantallas del panel.
// El dinero se guarda y se suma siempre en centavos enteros.

export const CURRENCIES = { DOP: { symbol: "RD$", label: "Pesos (RD$)" }, USD: { symbol: "US$", label: "Dólares (US$)" } } as const;
export type Currency = keyof typeof CURRENCIES;
/** La moneda en la que se comparan y suman todas las operaciones. */
export const BASE: Currency = "DOP";

/** Mil millones: por encima, casi seguro es un error al escribir. */
export const MAX_CENTS = 100_000_000_000;

/** "1,234.5" → 123450. Coma para miles y punto para centavos, como se escribe en el país. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/\s|RD\$|US\$|\$/gi, "");
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{0,2})?$/.test(clean)) return null;
  const [whole, decimals = ""] = clean.replaceAll(",", "").split(".");
  const cents = Number(whole) * 100 + Number(decimals.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

/** 123450 → "1,234.50" */
export function formatAmount(cents: number): string {
  const absolute = Math.abs(cents);
  const whole = String(Math.trunc(absolute / 100)).replace(/\B(?=(\d{3})+$)/g, ",");
  return `${cents < 0 ? "-" : ""}${whole}.${String(absolute % 100).padStart(2, "0")}`;
}

export const formatMoney = (cents: number, currency: Currency = BASE) => `${cents < 0 ? "-" : ""}${CURRENCIES[currency].symbol} ${formatAmount(Math.abs(cents))}`;

/** Reparte sin perder ni inventar centavos: los que sobran van a las partes con mayor fracción. */
export function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + BigInt(b), BigInt(0));
  if (sum <= BigInt(0)) return weights.map(() => 0);
  const parts = weights.map((w, i) => {
    const product = BigInt(total) * BigInt(w);
    return { i, cents: Number(product / sum), rest: product % sum };
  });
  let left = total - parts.reduce((a, p) => a + p.cents, 0);
  for (const p of [...parts].sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1))) {
    if (left <= 0) break;
    p.cents += 1;
    left -= 1;
  }
  return parts.map((p) => p.cents);
}

/** La tasa se maneja con 4 decimales: 58.25 → 582500. */
const RATE_SCALE = 10_000;
export const validRate = (rate: unknown): rate is number =>
  typeof rate === "number" && rate >= 1 && rate <= 1000 && Math.abs(rate * RATE_SCALE - Math.round(rate * RATE_SCALE)) < 1e-6;

/** Convierte a pesos con redondeo al centavo más cercano. */
export function toBase(cents: number, rate: number): number {
  const scaled = BigInt(cents) * BigInt(Math.round(rate * RATE_SCALE));
  return Number((scaled + BigInt(RATE_SCALE / 2)) / BigInt(RATE_SCALE));
}

/** Un precio en la otra moneda, a la tasa del día: así se cotiza en pesos lo que está en dólares, y al revés. */
export function exchange(cents: number, from: Currency, to: Currency, rate: number): number {
  if (from === to) return cents;
  if (to === BASE) return toBase(cents, rate);
  const scaled = BigInt(Math.round(rate * RATE_SCALE));
  return Number((BigInt(cents) * BigInt(RATE_SCALE) + scaled / BigInt(2)) / scaled);
}
