import type { Payload } from "payload";
import type { Cotizacione, Factura, Paquete, PreciosAracena, Producto, Servicio } from "@/payload-types";
import { lineParts } from "./billing";
import { formatMoney, type Currency } from "./money";

// Lo que cada empresa ofrece en su página, listo para una línea de cotización o
// factura. A quien no tiene precio en el sitio se le pone el último que se cotizó.

export type CatalogItem = {
  company: number;
  group: string;
  name: string;
  /** La descripción breve que va debajo del nombre */
  detail: string;
  /** En centavos. Vacío si no hay precio en el sitio ni se ha cotizado antes */
  price: number | null;
  currency: Currency;
  /** De dónde sale el precio, cuando conviene saberlo */
  note: string | null;
};
type Quoted = Pick<Cotizacione | Factura, "company" | "currency" | "lines">;

export const QUOTED_BEFORE = "Cotizado antes";
const MAX_DETAIL = 140;
const RECENT = 150;

const currencyOf = (symbol: string | null | undefined): Currency => (symbol === "US$" ? "USD" : "DOP");
const cents = (amount: number | null | undefined) => (typeof amount === "number" && amount > 0 ? Math.round(amount * 100) : null);
const idOf = (value: unknown) => (value && typeof value === "object" && "id" in value ? value.id : value) as number;
const nameOf = (value: unknown) => (value && typeof value === "object" && "name" in value ? String(value.name) : "");
export const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");
/** Los datos que quepan enteros: esto lo lee el cliente, y una frase cortada parece un error. */
function brief(parts: (string | null | undefined)[]): string {
  let text = "";
  for (const part of parts) {
    if (!part) continue;
    const longer = text ? `${text} · ${part}` : part;
    if (text && longer.length > MAX_DETAIL) break;
    text = longer;
  }
  return text;
}
const range = (from: number | null, to: number | null, currency: Currency) => (from && to && to > from ? `En el sitio: de ${formatMoney(from, currency)} a ${formatMoney(to, currency)}.` : null);

export function pieceItem(p: Producto, company: number): CatalogItem {
  const sizes = [p.width, p.depth, p.height];
  const size = sizes.every(Boolean) ? `${sizes.join(" × ")} cm (ancho, fondo y alto)` : null;
  const materials = (p.materials ?? []).map((m) => m.value).join(", ");
  return { company, group: nameOf(p.category) || "Piezas", name: p.name, detail: brief([p.code, size, materials]), price: cents(p.priceAmount), currency: currencyOf(p.priceCurrency), note: null };
}
export function packageItem(p: Paquete, company: number): CatalogItem {
  const [price, currency] = [cents(p.priceAmount), currencyOf(p.priceCurrency)];
  return { company, group: "Paquetes", name: `Paquete ${p.name}`, detail: brief([p.scale, ...(p.includes ?? [])]), price, currency, note: range(price, cents(p.priceTo), currency) };
}
export function areaItems(prices: PreciosAracena, company: number): CatalogItem[] {
  const currency = currencyOf(prices.currency);
  const of = (list: PreciosAracena["exterior"], group: string) =>
    (list ?? []).map((a) => ({ company, group, name: `Render de ${a.area.toLocaleLowerCase("es")}`, detail: "", price: cents(a.priceFrom), currency, note: range(cents(a.priceFrom), cents(a.priceTo), currency) }));
  return [...of(prices.exterior, "Renders de exteriores"), ...of(prices.interior, "Renders de interiores")];
}
export const serviceItem = (s: Servicio, company: number): CatalogItem => ({ company, group: "Servicios", name: s.title, detail: brief([s.summary]), price: null, currency: "DOP", note: null });

/** Agrega lo ya cotizado, de lo más reciente a lo más viejo: el último precio es el que vale. */
export function withQuoted(items: CatalogItem[], bills: Quoted[]): CatalogItem[] {
  const all = items.map((i) => ({ ...i }));
  const fixed = new Set(all.filter((i) => i.price !== null));
  for (const bill of bills) {
    for (const line of bill.lines ?? []) {
      const { name, detail } = lineParts(line.description);
      // «Parte de…» es lo que escribe el panel al facturar por partes: no es algo que se ofrezca
      if (!name || name.startsWith("Parte de «")) continue;
      const company = idOf(bill.company);
      const known = all.find((i) => i.company === company && sameName(i.name, name));
      if (!known) {
        const item = { company, group: QUOTED_BEFORE, name, detail, price: line.unitPrice, currency: bill.currency, note: null };
        all.push(item);
        fixed.add(item);
      } else if (!fixed.has(known)) {
        Object.assign(known, { price: line.unitPrice, currency: bill.currency, note: "Es el último precio que se cotizó." });
        fixed.add(known);
      }
    }
  }
  return all;
}

/** Todo lo que se puede escoger, de todas las empresas. Incluye lo oculto en el sitio: también se vende. */
export async function catalogItems(payload: Payload, companies: { id: number; brand?: string | null }[]): Promise<CatalogItem[]> {
  const all = { pagination: false, overrideAccess: true } as const;
  const of = (brand: string) => companies.find((c) => c.brand === brand)?.id;
  const [kormos, aracena] = [of("kormos"), of("aracena")];
  const recent = { sort: "-createdAt", limit: RECENT, depth: 0, overrideAccess: true } as const;
  const [pieces, packages, areas, services, quotes, invoices] = await Promise.all([
    kormos ? payload.find({ collection: "productos", sort: "_order", depth: 1, select: { name: true, code: true, category: true, width: true, depth: true, height: true, materials: true, priceAmount: true, priceCurrency: true }, populate: { categorias: { name: true } }, ...all }).then((r) => r.docs as unknown as Producto[]) : [],
    aracena ? payload.find({ collection: "paquetes", sort: "_order", depth: 0, ...all }).then((r) => r.docs) : [],
    aracena ? payload.findGlobal({ slug: "precios-aracena", depth: 0, overrideAccess: true }) : null,
    payload.find({ collection: "servicios", sort: "_order", depth: 0, ...all }).then((r) => r.docs),
    payload.find({ collection: "cotizaciones", where: { state: { in: ["emitida", "aprobada"] } }, ...recent }).then((r) => r.docs),
    payload.find({ collection: "facturas", where: { state: { equals: "emitida" }, quote: { exists: false } }, ...recent }).then((r) => r.docs),
  ]);
  const items = [
    ...pieces.map((p) => pieceItem(p, kormos!)),
    ...packages.map((p) => packageItem(p, aracena!)),
    ...(areas ? areaItems(areas, aracena!) : []),
    ...services.flatMap((s) => {
      const company = of(s.brand);
      return company ? [serviceItem(s, company)] : [];
    }),
  ];
  return withQuoted(items, [...quotes, ...invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
}
