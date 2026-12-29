import { waBlock, WHATSAPP_MAX_LENGTH, whatsappText } from "./whatsapp";

export type QuoteLine = { slug: string; code: string; name: string; dims: string | null; variantLabel: string; variant?: string; qty: number };
export type QuoteContact = { name?: string; note?: string };

/** Lo más que puede ocupar la nota: así las piezas siempre tienen sitio. */
export const NOTE_MAX_LENGTH = 300;

/**
 * Mensaje de «Mi selección». WhatsApp corta lo muy largo, así que se escribe con
 * tanto detalle como quepa: primero cada pieza en su bloque y con su enlace; si
 * no cabe, una línea por pieza; si tampoco, solo su código. `missing` dice cuántas
 * piezas quedaron fuera, para avisar a la persona antes de enviarlo.
 */
export function quoteMessage(lines: QuoteLine[], contact: QuoteContact, siteUrl: string): { paragraphs: string[]; missing: number } {
  const total = lines.reduce((n, l) => n + l.qty, 0);
  const head = `Me gustaría cotizar ${total === 1 ? "esta pieza" : `estas ${total} piezas`}:`;
  const tail = waBlock("Mis datos", [
    ["Nombre", contact.name],
    ["Nota", contact.note],
  ]);
  const wrap = (body: string[]) => [head, ...body, tail].filter(Boolean);
  const fits = (body: string[]) => whatsappText("kormos", ...wrap(body)).length <= WHATSAPP_MAX_LENGTH;

  const detailed = (withLinks: number) =>
    lines.map((l, i) => {
      const block = waBlock(`${i + 1}. ${l.name}`, [
        ["Código", l.code],
        [l.variantLabel, l.variant],
        ["Medidas", l.dims],
        ["Cantidad", l.qty],
      ]);
      return i < withLinks ? `${block}\n${siteUrl}/kormos/catalogo/${l.slug}` : block;
    });
  for (let links = lines.length; links >= 0; links--) if (fits(detailed(links))) return { paragraphs: wrap(detailed(links)), missing: 0 };

  const row = (named: boolean) => (l: QuoteLine) => [`${l.qty} × ${named ? `${l.name} (${l.code})` : l.code}`, l.variant].filter(Boolean).join(", ");
  const named = lines.map(row(true)).join("\n");
  if (fits([named])) return { paragraphs: wrap([named]), missing: 0 };

  const short = lines.map(row(false));
  for (let count = short.length; count > 0; count--) {
    const rest = short.length - count;
    const body = [...short.slice(0, count), ...(rest ? [`Y ${rest} más que les paso por aquí.`] : [])].join("\n");
    if (fits([body])) return { paragraphs: wrap([body]), missing: rest };
  }
  return { paragraphs: wrap([]), missing: short.length };
}
