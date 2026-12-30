import fs from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { discountLabel, INVOICE_TITLE, lineParts, NOT_FISCAL } from "../billing";
import { formatDay } from "../days";
import { formatAmount, formatMoney, type Currency } from "../money";
import { WORDMARKS } from "./wordmarks";

export type Party = { name: string; legalName?: string | null; taxId?: string | null; phone?: string | null; email?: string | null; address?: string | null };
export type Issuer = Party & { instagram?: string | null; brand?: "arpad" | "kormos" | "aracena" | null; paymentInfo?: string | null };

/** Todo lo que sale en la cotización o factura, congelado al emitirla. El PDF depende solo de esto. */
export type BillSnapshot = {
  number: string;
  company: Issuer;
  client: Party;
  project: string | null;
  concept: string;
  date: string;
  dueDate: string | null;
  currency: Currency;
  lines: { description: string; quantity: number; unitPrice: number; amount: number }[];
  subtotal: number;
  discount: number;
  /** Si se escribió como porcentaje */
  discountPercent?: number | null;
  total: number;
  schedule: { label: string; amount: number }[];
  terms: string | null;
  notes: string | null;
  /** Solo en las cotizaciones */
  depositPercent?: number | null;
  deliveryTime?: string | null;
  /** Número de la cotización que se factura */
  quote?: string | null;
};
export type ReceiptSnapshot = {
  number: string;
  company: Issuer;
  client: Party | null;
  project: string | null;
  concept: string;
  date: string;
  currency: Currency;
  amount: number;
  method: string | null;
  reference: string | null;
  invoice: { number: string; currency: Currency; total: number; applied: number; paid: number } | null;
};

export const COLORS = { aracena: "#3a4a3d", arpad: "#062045", kormos: "#463d34" } as const;
export const INK = "#1e1b18";
export const SOFT = "#6e675e";
export const LINE = "#d9d3c9";
export const MARGIN = 54;
// Tamaño carta, el de las impresoras del país
const [WIDTH, HEIGHT] = [612, 792];
export const RIGHT = WIDTH - MARGIN;
export const CONTENT = RIGHT - MARGIN;
export const BOTTOM = HEIGHT - 72;

// Las mismas tipografías del sitio, en TTF: el formato web (WOFF2) sale en blanco dentro de un PDF.
// La ruta va escrita entera para que la publicación incluya los archivos.
let fonts: Promise<[Buffer, Buffer]> | null = null;
const loadFonts = () => (fonts ??= Promise.all([fs.readFile(path.join(process.cwd(), "src/payload/finance/pdf/fuentes/jost.ttf")), fs.readFile(path.join(process.cwd(), "src/payload/finance/pdf/fuentes/marcellus.ttf"))]));

export type Doc = InstanceType<typeof PDFDocument>;

export async function build(title: string, issuer: Issuer, draw: (doc: Doc, color: string) => void, { watermark, footer = NOT_FISCAL, fonts }: { watermark?: string; footer?: string; fonts?: { body: Buffer; display: Buffer; note: Buffer } } = {}): Promise<Buffer> {
  const [body, display] = fonts ? [fonts.body, fonts.display] : await loadFonts();
  const doc = new PDFDocument({ size: [WIDTH, HEIGHT], margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 0 }, bufferPages: true, lang: "es-DO", font: null as unknown as string, info: { Title: title, Author: issuer.name, Creator: issuer.name, Producer: issuer.name } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont("body", body);
  doc.registerFont("display", display);
  if (fonts) doc.registerFont("note", fonts.note);
  const color = issuer.brand ? COLORS[issuer.brand] : INK;
  doc.font("body").fontSize(10).fillColor(INK);
  draw(doc, color);

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    if (watermark) {
      doc.save().rotate(-35, { origin: [WIDTH / 2, HEIGHT / 2] }).font("display").fontSize(92).fillColor(SOFT, 0.13);
      doc.text(watermark, 0, HEIGHT / 2 - 50, { width: WIDTH, align: "center", lineBreak: false }).restore();
    }
    rule(doc, HEIGHT - 60);
    doc.font("body").fontSize(8.5).fillColor(SOFT, 1);
    doc.text(footer, MARGIN, HEIGHT - 50, { width: CONTENT - 90, lineBreak: false });
    doc.text(`Página ${i + 1} de ${count}`, RIGHT - 90, HEIGHT - 50, { width: 90, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}

export const rule = (doc: Doc, y: number, color = LINE) => doc.moveTo(MARGIN, y).lineTo(RIGHT, y).lineWidth(0.7).strokeColor(color).stroke();
export const label = (doc: Doc, text: string, x: number, y: number, options: PDFKit.Mixins.TextOptions = {}) => doc.font("body").fontSize(8.5).fillColor(SOFT).text(text, x, y, options);

/** Si no cabe lo que sigue, empieza otra página. */
export function room(doc: Doc, y: number, needed: number): number {
  if (y + needed <= BOTTOM) return y;
  doc.addPage();
  return MARGIN;
}

/** Texto largo que puede pasar a otra página, línea por línea. */
function paragraph(doc: Doc, title: string, text: string, start: number): number {
  let y = room(doc, start, 28);
  label(doc, title, MARGIN, y);
  y += 14;
  for (const part of text.split("\n")) {
    doc.font("body").fontSize(10).fillColor(INK);
    const height = Math.max(doc.heightOfString(part || " ", { width: CONTENT, lineGap: 2 }), 13);
    y = room(doc, y, Math.min(height, BOTTOM - MARGIN));
    doc.text(part || " ", MARGIN, y, { width: CONTENT, lineGap: 2 });
    y += height;
  }
  return y + 14;
}

const contact = (p: Party) => [p.legalName && p.legalName !== p.name ? p.legalName : null, p.taxId ? `RNC o cédula: ${p.taxId}` : null, p.address, p.phone, p.email].filter((x): x is string => Boolean(x));

export function header(doc: Doc, color: string, issuer: Issuer, title: string, number: string): number {
  if (issuer.brand) {
    const mark = WORDMARKS[issuer.brand];
    const scale = Math.min(150 / mark.width, 46 / mark.height);
    doc.save().translate(MARGIN, MARGIN - 4).scale(scale).path(mark.path).fill(color, "even-odd").restore();
  } else doc.font("display").fontSize(20).fillColor(color).text(issuer.name, MARGIN, MARGIN, { width: 250 });
  doc.font("display").fontSize(20).fillColor(color).text(title, RIGHT - 260, MARGIN - 4, { width: 260, align: "right" });
  doc.font("body").fontSize(11).fillColor(INK).text(number, RIGHT - 260, MARGIN + 22, { width: 260, align: "right" });
  const lines = [issuer.brand ? issuer.name : null, ...contact(issuer)].filter(Boolean).join("\n");
  doc.fontSize(9).fillColor(SOFT).text(lines, MARGIN, MARGIN + 54, { width: 280, lineGap: 1.5 });
  const y = Math.max(doc.y, MARGIN + 70) + 16;
  rule(doc, y, color);
  return y + 16;
}

function parties(doc: Doc, y: number, who: string, client: Party | null, facts: [string, string | null][]): number {
  label(doc, who, MARGIN, y);
  doc.font("body").fontSize(12).fillColor(INK).text(client?.name ?? "Sin indicar", MARGIN, y + 13, { width: 270 });
  if (client) doc.fontSize(9).fillColor(SOFT).text(contact(client).join("\n"), MARGIN, doc.y + 2, { width: 270, lineGap: 1.5 });
  const left = doc.y;
  let right = y;
  for (const [name, value] of facts) {
    if (!value) continue;
    label(doc, name, MARGIN + 300, right + 1, { width: 70 });
    doc.font("body").fontSize(10).fillColor(INK).text(value, MARGIN + 372, right, { width: RIGHT - MARGIN - 372, align: "right" });
    right = doc.y + 5;
  }
  return Math.max(left, right) + 20;
}

const totalRow = (doc: Doc, y: number, name: string, value: string, strong = false) => {
  doc.font("body").fontSize(strong ? 13 : 10).fillColor(strong ? INK : SOFT);
  doc.text(name, RIGHT - 250, y, { width: 110 });
  doc.fillColor(INK).text(value, RIGHT - 140, y, { width: 140, align: "right" });
  return y + (strong ? 22 : 17);
};

const COLUMNS = { quantity: { x: MARGIN + 262, width: 56 }, price: { x: MARGIN + 322, width: 86 }, amount: { x: MARGIN + 412, width: CONTENT - 412 } };
function tableHead(doc: Doc, y: number, color: string): number {
  label(doc, "Descripción", MARGIN, y);
  label(doc, "Cantidad", COLUMNS.quantity.x, y, { width: COLUMNS.quantity.width, align: "right" });
  label(doc, "Precio", COLUMNS.price.x, y, { width: COLUMNS.price.width, align: "right" });
  label(doc, "Importe", COLUMNS.amount.x, y, { width: COLUMNS.amount.width, align: "right" });
  rule(doc, y + 15, color);
  return y + 23;
}

export const quantityText = (q: number) => {
  const [whole, decimals] = String(q).split(".");
  return whole.replace(/\B(?=(\d{3})+$)/g, ",") + (decimals ? `.${decimals}` : "");
};

export function renderInvoice(s: BillSnapshot, draft = false): Promise<Buffer> {
  return build(
    `${INVOICE_TITLE} ${s.number}`,
    s.company,
    (doc, color) => {
      let y = header(doc, color, s.company, INVOICE_TITLE, s.number);
      y = parties(doc, y, "Para", s.client, [["Fecha", formatDay(s.date)], ["Vence", s.dueDate && formatDay(s.dueDate)], ["Cotización", s.quote ?? null], ["Proyecto", s.project], ["Concepto", s.concept]]);
      y = tableHead(doc, y, color);
      for (const l of s.lines) {
        doc.font("body").fontSize(10);
        const { name, detail } = lineParts(l.description);
        const text = { width: 252, lineGap: 1.5 };
        const first = doc.heightOfString(name, text);
        const height = first + (detail ? doc.fontSize(9).heightOfString(detail, text) + 1 : 0);
        const next = room(doc, y, Math.min(height + 12, BOTTOM - MARGIN));
        y = next === y ? y : tableHead(doc, next, color);
        doc.font("body").fontSize(10).fillColor(INK);
        doc.text(name, MARGIN, y, text);
        if (detail) doc.fontSize(9).fillColor(SOFT).text(detail, MARGIN, y + first + 1, text).fontSize(10).fillColor(INK);
        doc.text(quantityText(l.quantity), COLUMNS.quantity.x, y, { width: COLUMNS.quantity.width, align: "right" });
        doc.text(formatAmount(l.unitPrice), COLUMNS.price.x, y, { width: COLUMNS.price.width, align: "right" });
        doc.text(formatAmount(l.amount), COLUMNS.amount.x, y, { width: COLUMNS.amount.width, align: "right" });
        y += height + 6;
        rule(doc, y);
        y += 7;
      }
      y = room(doc, y + 6, 70 + s.schedule.length * 17);
      if (s.discount > 0) {
        y = totalRow(doc, y, "Subtotal", formatMoney(s.subtotal, s.currency));
        y = totalRow(doc, y, discountLabel({ ...s, percent: s.discountPercent }), formatMoney(0 - s.discount, s.currency));
      }
      y = totalRow(doc, y + 2, "Total", formatMoney(s.total, s.currency), true);
      for (const p of s.schedule) y = totalRow(doc, y, p.label, formatMoney(p.amount, s.currency));
      y += 16;
      if (s.terms) y = paragraph(doc, "Condiciones de pago", s.terms, y);
      if (s.company.paymentInfo) y = paragraph(doc, "Cómo pagar", s.company.paymentInfo, y);
      if (s.notes) paragraph(doc, "Observaciones", s.notes, y);
    },
    { watermark: draft ? "BORRADOR" : undefined },
  );
}

export function renderReceipt(s: ReceiptSnapshot): Promise<Buffer> {
  return build(`Recibo de pago ${s.number}`, s.company, (doc, color) => {
    let y = header(doc, color, s.company, "Recibo de pago", s.number);
    y = parties(doc, y, "Recibido de", s.client, [["Fecha", formatDay(s.date)], ["Proyecto", s.project], ["Forma", s.method], ["Referencia", s.reference]]);
    label(doc, "Monto recibido", MARGIN, y);
    doc.font("body").fontSize(26).fillColor(color).text(formatMoney(s.amount, s.currency), MARGIN, y + 12, { width: CONTENT });
    y = doc.y + 14;
    y = paragraph(doc, "Por concepto de", s.concept, y);
    if (s.invoice) {
      const { number, currency, total, applied, paid } = s.invoice;
      rule(doc, y);
      y += 14;
      y = totalRow(doc, y, INVOICE_TITLE, number);
      y = totalRow(doc, y, "Total", formatMoney(total, currency));
      if (paid !== applied) y = totalRow(doc, y, "Pagado antes", formatMoney(paid - applied, currency));
      y = totalRow(doc, y, "Este pago", formatMoney(applied, currency));
      y = totalRow(doc, y + 2, "Pendiente", formatMoney(total - paid, currency), true);
    }
    y = room(doc, y + 60, 40);
    doc.moveTo(MARGIN, y).lineTo(MARGIN + 210, y).lineWidth(0.7).strokeColor(SOFT).stroke();
    label(doc, `Recibido por ${s.company.name}`, MARGIN, y + 6, { width: 260 });
  });
}
