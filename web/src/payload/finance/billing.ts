// Cuentas de una factura. Sin dependencias de servidor: la pantalla muestra
// exactamente lo mismo que calcula el servidor al guardar.

import { distribute, MAX_CENTS } from "./money";

export type LineInput = { description: string; quantity: number; unitPrice: number };
export type DiscountType = "monto" | "porcentaje";
export type Bill = { lines: (LineInput & { amount: number })[]; subtotal: number; discount: number; total: number };

/** Título del PDF. En el panel se llama «factura interna»; el documento no debe parecer un comprobante fiscal. */
export const INVOICE_TITLE = "Nota de cobro";
export const QUOTE_TITLE = "Cotización";
/** Texto que lleva todo documento mientras el panel no emita comprobantes fiscales. */
export const NOT_FISCAL = "Documento interno. No válido como comprobante fiscal.";

/** Cada línea guarda un solo texto: el nombre de lo que se ofrece y, debajo, su descripción breve. */
export function lineParts(description: string): { name: string; detail: string } {
  const [name, ...rest] = description.trim().split(/\r?\n/);
  return { name: name.trim(), detail: rest.join("\n").trim() };
}
export const joinLine = (name: string, detail: string) => [name.trim(), detail.trim()].filter(Boolean).join("\n");
/** Lo que dice el concepto si nadie escribe otro: lo primero que se ofrece y cuánto más hay. */
export function conceptOf(names: string[]): string {
  const [first, ...rest] = names.map((n) => n.trim()).filter(Boolean);
  if (!first) return "";
  const more = rest.length > 0 ? ` y ${rest.length} más` : "";
  return `${first.slice(0, 120 - more.length)}${more}`;
}
/** «Descuento (10 %)». Si se escribió como monto, dice qué parte del total es. */
export function discountLabel({ subtotal, discount, percent }: { subtotal: number; discount: number; percent?: number | null }): string {
  const shown = percent ?? Math.round((discount / subtotal) * 10_000) / 100;
  return shown > 0 ? `Descuento (${shown} %)` : "Descuento";
}
/** El porcentaje tal como se escribió, o nada si fue un monto. */
export const writtenPercent = (type: DiscountType, value: number) => (type === "porcentaje" && value > 0 ? value : null);

const MILLI = 1000;
/** Cantidades con hasta 3 decimales: 2.5 metros, 0.75 días. */
export const validQuantity = (q: unknown): q is number => typeof q === "number" && q > 0 && q <= 1_000_000 && Math.abs(q * MILLI - Math.round(q * MILLI)) < 1e-6;
/** Porcentajes con hasta 2 decimales. */
export const validPercent = (p: unknown): p is number => typeof p === "number" && p > 0 && p <= 100 && Math.abs(p * 100 - Math.round(p * 100)) < 1e-6;

const lineAmount = (quantity: number, unitPrice: number) => Number((BigInt(Math.round(quantity * MILLI)) * BigInt(unitPrice) + BigInt(MILLI / 2)) / BigInt(MILLI));
/** Una parte del total, en centavos. Lo que resta es siempre total − parte: nunca se pierde un centavo. */
export const percentOf = (total: number, percent: number) => distribute(total, [Math.round(percent * 100), 10_000 - Math.round(percent * 100)])[0];

/** Devuelve la cuenta, o el motivo por el que no se puede hacer. */
export function computeBill(lines: LineInput[], discountType: DiscountType, discountValue: number): Bill | string {
  if (lines.length === 0) return "Agrega al menos una línea.";
  const priced = [];
  for (const [i, l] of lines.entries()) {
    if (!l.description.trim()) return `Escoge o escribe qué se ofrece en la línea ${i + 1}.`;
    if (!validQuantity(l.quantity)) return `Revisa la cantidad de la línea ${i + 1}: debe ser mayor que cero, con hasta 3 decimales.`;
    if (!Number.isSafeInteger(l.unitPrice) || l.unitPrice <= 0 || l.unitPrice > MAX_CENTS) return `Revisa el precio de la línea ${i + 1}.`;
    priced.push({ description: l.description.trim(), quantity: l.quantity, unitPrice: l.unitPrice, amount: lineAmount(l.quantity, l.unitPrice) });
  }
  const subtotal = priced.reduce((a, l) => a + l.amount, 0);
  if (subtotal > MAX_CENTS) return "El total es demasiado grande. Revisa las cantidades y los precios.";
  if (discountValue && discountType === "porcentaje" && !validPercent(discountValue)) return "El descuento va de 0 a 100 %.";
  if (discountValue && discountType === "monto" && (!Number.isSafeInteger(discountValue) || discountValue < 0)) return "Revisa el descuento.";
  const discount = !discountValue ? 0 : discountType === "porcentaje" ? percentOf(subtotal, discountValue) : discountValue;
  if (discount >= subtotal) return "El descuento no puede ser igual o mayor que el subtotal.";
  return { lines: priced, subtotal, discount, total: subtotal - discount };
}

/** Los dos pagos acordados. Sin anticipo, uno solo. */
export function schedule(total: number, depositPercent: number | null | undefined): { label: string; amount: number }[] {
  if (!depositPercent || depositPercent >= 100) return [];
  const deposit = percentOf(total, depositPercent);
  const rest = Math.round((100 - depositPercent) * 100) / 100;
  return [
    { label: `Al iniciar (${depositPercent} %)`, amount: deposit },
    { label: `Al terminar (${rest} %)`, amount: total - deposit },
  ];
}

export const STATUSES = {
  borrador: { label: "Borrador", tone: "soon" },
  pendiente: { label: "Pendiente", tone: "order" },
  parcial: { label: "Pago parcial", tone: "order" },
  vencida: { label: "Vencida", tone: "out" },
  pagada: { label: "Pagada", tone: "ok" },
  anulada: { label: "Anulada", tone: "out" },
} as const;
export type Status = keyof typeof STATUSES;

/** Solo se guarda si es borrador, emitida o anulada. Lo demás depende de los cobros y de la fecha. */
export function statusOf(invoice: { state: "borrador" | "emitida" | "anulada"; total: number; paid: number; dueDay: string | null }, today: string): Status {
  if (invoice.state !== "emitida") return invoice.state;
  if (invoice.paid >= invoice.total) return "pagada";
  if (invoice.dueDay && invoice.dueDay < today) return "vencida";
  return invoice.paid > 0 ? "parcial" : "pendiente";
}

export const QUOTE_STATUSES = {
  borrador: { label: "Borrador", tone: "soon" },
  pendiente: { label: "Esperando respuesta", tone: "order" },
  vencida: { label: "Vencida", tone: "out" },
  aprobada: { label: "Aprobada", tone: "ok" },
  "en-parte": { label: "Facturada en parte", tone: "order" },
  facturada: { label: "Facturada", tone: "ok" },
  rechazada: { label: "Rechazada", tone: "out" },
  anulada: { label: "Anulada", tone: "out" },
} as const;
export type QuoteState = "borrador" | "emitida" | "aprobada" | "rechazada" | "anulada";

/** Igual que en las facturas: vencer y facturarse no se guardan, salen de la fecha y de sus facturas. */
export function quoteStatusOf(quote: { state: QuoteState; total: number; billed: number; dueDay: string | null }, today: string): keyof typeof QUOTE_STATUSES {
  if (quote.state === "emitida") return quote.dueDay && quote.dueDay < today ? "vencida" : "pendiente";
  if (quote.state !== "aprobada" || quote.billed <= 0) return quote.state;
  return quote.billed >= quote.total ? "facturada" : "en-parte";
}

/** Días entre dos días del calendario. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

export const METHOD_LABELS = { transferencia: "Transferencia", efectivo: "Efectivo", tarjeta: "Tarjeta", cheque: "Cheque", otra: "Otra" } as const;
