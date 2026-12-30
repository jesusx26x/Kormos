import fs from "node:fs/promises";
import path from "node:path";
import { lineParts, QUOTE_TITLE } from "../billing";
import { dbToDay, formatDay } from "../days";
import { CURRENCIES, formatAmount } from "../money";
import { BOTTOM, build, CONTENT, MARGIN, quantityText, RIGHT, room, type BillSnapshot, type Doc, type Issuer } from "./render";
import { ARACENA_MONOGRAM, WORDMARKS } from "./wordmarks";

// La cotización conserva la plantilla que las tres empresas usaban en Excel: logotipo,
// contacto, dos recuadros, tabla con líneas y nota. Liberation Serif y Carlito son las
// letras libres con las mismas medidas que Times New Roman y Calibri.

let assets: Promise<{ body: Buffer; display: Buffer; note: Buffer; arpad: Buffer }> | null = null;
const loadAssets = () =>
  (assets ??= (async () => {
    const [body, display, note, arpad] = await Promise.all([
      fs.readFile(path.join(process.cwd(), "src/payload/finance/pdf/fuentes/LiberationSerif-Regular.ttf")),
      fs.readFile(path.join(process.cwd(), "src/payload/finance/pdf/fuentes/LiberationSerif-Bold.ttf")),
      fs.readFile(path.join(process.cwd(), "src/payload/finance/pdf/fuentes/Carlito-Regular.ttf")),
      fs.readFile(path.join(process.cwd(), "src/payload/finance/pdf/logos/arpad.png")),
    ]);
    return { body, display, note, arpad };
  })());

const BLACK = "#000000";
const LOGOS = {
  aracena: { ...ARACENA_MONOGRAM, color: BLACK, box: [100, 100] },
  kormos: { ...WORDMARKS.kormos, color: BLACK, box: [242, 68] },
} as const;
const LOGO_SPACE = 100;

const [QUANTITY, DESCRIPTION, PRICE, AMOUNT] = [
  { x: MARGIN, width: 68 },
  { x: MARGIN + 68, width: CONTENT - 68 - 2 * 98 },
  { x: RIGHT - 2 * 98, width: 98 },
  { x: RIGHT - 98, width: 98 },
];
const COLUMNS = [QUANTITY, DESCRIPTION, PRICE, AMOUNT];
type Box = { x: number; width: number };

const stroke = (doc: Doc) => doc.lineWidth(0.8).strokeColor(BLACK).stroke();
const cells = (doc: Doc, y: number, height: number, columns: Box[]) => {
  for (const c of columns) doc.rect(c.x, y, c.width, height);
  stroke(doc);
};

/** «Cliente: Ana», con el nombre del dato en negrita. Devuelve dónde sigue lo próximo. */
function fact(doc: Doc, name: string, value: string, x: number, y: number, width: number, size = 11): number {
  doc.fontSize(size).fillColor(BLACK).font("display").text(`${name}: `, x, y, { width, continued: true }).font("body").text(value);
  return doc.y + 2;
}
const factHeight = (doc: Doc, name: string, value: string, width: number, size = 11) => doc.font("display").fontSize(size).heightOfString(`${name}: ${value}`, { width }) + 2;

/** Moneda a la izquierda y cifra a la derecha. Una cifra muy larga se achica antes que salirse. */
function money(doc: Doc, box: Box, y: number, height: number, cents: number, symbol?: string) {
  const text = formatAmount(cents);
  const inner = box.width - 12;
  let size = 11;
  doc.font("body").fontSize(size);
  while (size > 6 && doc.widthOfString(text) + (symbol ? doc.widthOfString(symbol) + 4 : 0) > inner) doc.fontSize((size -= 0.5));
  const top = y + (height - doc.currentLineHeight()) / 2;
  if (symbol) doc.text(symbol, box.x + 6, top, { lineBreak: false });
  doc.text(text, box.x + 6, top, { width: inner, align: "right", lineBreak: false });
}

function letterhead(doc: Doc, c: Issuer, arpad: Buffer): number {
  const top = MARGIN - 6;
  // El de Arpad lleva su lema, que el trazo del sitio no tiene
  if (c.brand === "arpad") doc.image(arpad, MARGIN, top + 16, { width: 270 });
  else if (c.brand) {
    const logo = LOGOS[c.brand];
    const scale = Math.min(logo.box[0] / logo.width, logo.box[1] / logo.height);
    doc.save().translate(MARGIN, top + (LOGO_SPACE - logo.height * scale) / 2).scale(scale).path(logo.path).fill(logo.color, "even-odd").restore();
  } else doc.font("display").fontSize(24).fillColor(BLACK).text(c.name, MARGIN, top + 36, { width: 300 });

  const start = top + LOGO_SPACE + 14;
  doc.font("body").fontSize(9).fillColor(BLACK);
  const company = [c.legalName && c.legalName !== c.name ? c.legalName : null, c.taxId ? `RNC: ${c.taxId}` : null, c.address, c.phone ? `Tel.: ${c.phone}` : null].filter(Boolean).join("\n");
  doc.text(company, MARGIN, start, { width: 250, lineGap: 2 });
  const left = company ? doc.y : start;
  let right = start;
  for (const [name, value] of [["Email", c.email], ["Instagram", c.instagram?.replace(/^@/, "")]]) {
    if (!value) continue;
    const text = `${name}: `;
    const x = RIGHT - doc.font("body").fontSize(9).widthOfString(value) - doc.font("display").widthOfString(text);
    doc.text(text, x, right, { continued: true, lineBreak: false }).font("body").text(value, { lineBreak: false });
    right += 12.5;
  }
  const y = Math.max(left, right) + 8;
  doc.font("display").fontSize(17).text(QUOTE_TITLE, MARGIN, y, { width: CONTENT, align: "center" });
  return doc.y + 9;
}

const shortDay = (value: string) => dbToDay(value).split("-").reverse().join("/");

function parties(doc: Doc, y: number, s: BillSnapshot): number {
  const [client, facts] = [
    { x: MARGIN, width: 306 },
    { x: MARGIN + 316, width: CONTENT - 316 },
  ];
  const about = (
    [
      ["Cliente", s.client.name],
      ["RNC o cédula", s.client.taxId],
      ["Teléfono", s.client.phone],
      ["Dirección", s.client.address],
      ["Comentario", s.concept],
    ] as [string, string | null | undefined][]
  ).filter((x): x is [string, string] => Boolean(x[1]));
  const about2: [string, string][] = [["No. Cotización", s.number], ["Fecha", shortDay(s.date)], ...(s.dueDate ? [["Válida hasta", shortDay(s.dueDate)] as [string, string]] : [])];
  const inner = client.width - 22;
  const heights = [about.reduce((a, [n, v]) => a + factHeight(doc, n, v, inner), 0), about2.reduce((a, [n, v]) => a + factHeight(doc, n, v, facts.width - 20), 0)];
  const height = Math.max(68, Math.max(...heights) + 18);
  for (const b of [client, facts]) doc.roundedRect(b.x, y, b.width, height, 13);
  stroke(doc);
  let at = y + (height - heights[0]) / 2 + 1;
  for (const [n, v] of about) at = fact(doc, n, v, client.x + 11, at, inner);
  at = y + (height - heights[1]) / 2 + 1;
  for (const [n, v] of about2) at = fact(doc, n, v, facts.x + 11, at, facts.width - 20);
  return y + height + 26;
}

function tableHead(doc: Doc, y: number): number {
  const height = 34;
  cells(doc, y, height, COLUMNS);
  doc.font("display").fontSize(11).fillColor(BLACK);
  for (const [i, name] of ["Cantidad", "Descripción", "Precio", "Total"].entries()) doc.text(name, COLUMNS[i].x, y + (height - doc.currentLineHeight()) / 2, { width: COLUMNS[i].width, align: "center" });
  return y + height;
}

function lines(doc: Doc, start: number, s: BillSnapshot): number {
  const { symbol } = CURRENCIES[s.currency];
  let y = tableHead(doc, start);
  for (const l of s.lines) {
    const text = { width: DESCRIPTION.width - 10, lineGap: 1.5 };
    const { name, detail } = lineParts(l.description);
    const first = doc.font("body").fontSize(11).heightOfString(name, text);
    const wanted = first + (detail ? doc.fontSize(9).heightOfString(detail, text) + 1 : 0);
    // Una sola línea conserva el aire de la plantilla; con muchas, se aprietan para no gastar hojas
    const height = Math.min(Math.max(wanted + 16, s.lines.length > 4 ? 28 : 52), BOTTOM - MARGIN - 40);
    const next = room(doc, y, height);
    if (next !== y) y = tableHead(doc, next);
    cells(doc, y, height, COLUMNS);
    const top = y + (height - wanted) / 2 + 1;
    doc.font("body").fontSize(11).fillColor(BLACK).text(name, DESCRIPTION.x + 5, top, text);
    if (detail) doc.fontSize(9).text(detail, DESCRIPTION.x + 5, top + first + 1, text);
    doc.font("display").fontSize(11).text(quantityText(l.quantity), QUANTITY.x, y + (height - doc.currentLineHeight()) / 2, { width: QUANTITY.width, align: "center" });
    money(doc, PRICE, y, height, l.unitPrice, symbol);
    money(doc, AMOUNT, y, height, l.amount, symbol);
    y += height;
  }
  return y;
}

function totals(doc: Doc, start: number, s: BillSnapshot): number {
  const { symbol } = CURRENCIES[s.currency];
  const percent = s.discountPercent ?? Math.round((s.discount / s.subtotal) * 10_000) / 100;
  const rows: [string, number][] = [[`Total Bruto ${symbol}`, s.subtotal], ...(s.discount > 0 ? [[`Descuento ${percent} %`, s.discount] as [string, number]] : []), [`Total Neto ${symbol}`, s.total]];
  const height = 24;
  let y = room(doc, start + 14, rows.length * height);
  for (const [name, value] of rows) {
    cells(doc, y, height, [PRICE, AMOUNT]);
    doc.font("body").fontSize(11).fillColor(BLACK).text(name, PRICE.x + 3, y + (height - doc.currentLineHeight()) / 2, { lineBreak: false });
    money(doc, AMOUNT, y, height, value);
    y += height;
  }
  return y;
}

/** Vigencia, anticipo y entrega se escriben solos con los datos de la cotización: nunca contradicen sus montos. */
function noteOf(s: BillSnapshot): string {
  const [deposit] = s.schedule;
  return [
    s.dueDate ? `La presente cotización tiene vigencia hasta el ${formatDay(s.dueDate)}.` : null,
    deposit ? `Para la confirmación del servicio se requiere un anticipo del ${s.depositPercent} % del valor total del trabajo (${CURRENCIES[s.currency].symbol} ${formatAmount(deposit.amount)}). El monto restante deberá ser cancelado contra entrega del proyecto.` : null,
    s.deliveryTime ? `Tiempo de entrega: ${s.deliveryTime}.`.replace("..", ".") : null,
    s.terms,
    s.notes,
  ]
    .filter(Boolean)
    .join("\n");
}

function wrap(doc: Doc, text: string, width: number): string[] {
  const out: string[] = [];
  for (const part of text.split(/\r?\n/)) {
    let line = "";
    for (const word of part.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (!line || doc.widthOfString(longer) <= width) line = longer;
      else {
        out.push(line);
        line = word;
      }
      // Una sola palabra más ancha que el recuadro (un enlace, por ejemplo)
      while (doc.widthOfString(line) > width) {
        let cut = line.length - 1;
        while (cut > 1 && doc.widthOfString(line.slice(0, cut)) > width) cut--;
        out.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    out.push(line);
  }
  return out;
}

function note(doc: Doc, start: number, s: BillSnapshot) {
  const text = noteOf(s);
  if (!text) return;
  const [x, width, step] = [MARGIN + 9, 322, 12.6];
  doc.font("note").fontSize(10).fillColor(BLACK);
  let rest = ["Nota:", ...wrap(doc, text, width - 8)];
  let y = room(doc, start + 28, Math.min(rest.length, 4) * step + 8);
  while (rest.length > 0) {
    const fit = rest.slice(0, Math.floor((BOTTOM - y - 8) / step));
    rest = rest.slice(fit.length);
    doc.rect(x, y, width, fit.length * step + 7);
    stroke(doc);
    doc.font("note").fontSize(10).fillColor(BLACK);
    for (const [i, line] of fit.entries()) doc.text(line, x + 4, y + 4 + i * step, { lineBreak: false });
    if (rest.length > 0) {
      doc.addPage();
      y = MARGIN;
    }
  }
}

export async function renderQuote(s: BillSnapshot, draft = false): Promise<Buffer> {
  const { arpad, ...fonts } = await loadAssets();
  return build(
    `${QUOTE_TITLE} ${s.number}`,
    s.company,
    (doc) => {
      const y = parties(doc, letterhead(doc, s.company, arpad), s);
      note(doc, totals(doc, lines(doc, y, s), s), s);
    },
    { watermark: draft ? "BORRADOR" : undefined, footer: "No válida como comprobante fiscal.", fonts },
  );
}
