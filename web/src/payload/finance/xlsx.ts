import { strToU8, zipSync } from "fflate";
import { dayToDb } from "./days";

// Un archivo de Excel sencillo: hojas con títulos, textos, montos y fechas de
// verdad, para poder sumar y filtrar. Los textos van siempre como texto: nada
// de lo que alguien escriba en el panel puede llegar a ejecutarse como fórmula.

export type Cell = string | null | undefined | { cents: number; bold?: boolean } | { day: string } | { count: number } | { percent: number | null } | { title: string } | { head: string; right?: boolean } | { bold: string };
export type Sheet = { name: string; widths: number[]; rows: Cell[][]; /** Filas que quedan fijas arriba */ frozen?: number };

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const OFFICE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
// Los caracteres de control rompen el XML
const escape = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const STYLE = { text: 0, money: 1, day: 2, percent: 3, title: 4, head: 5, headRight: 6, bold: 7, moneyBold: 8 };
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]\\-#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFEAE2"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="9">${[
  '<xf><alignment vertical="top" wrapText="1"/></xf>',
  '<xf numFmtId="164" applyNumberFormat="1"><alignment vertical="top"/></xf>',
  '<xf numFmtId="165" applyNumberFormat="1"><alignment vertical="top" horizontal="left"/></xf>',
  '<xf numFmtId="10" applyNumberFormat="1"><alignment vertical="top"/></xf>',
  '<xf fontId="2" applyFont="1"/>',
  '<xf fontId="1" fillId="2" applyFont="1" applyFill="1"/>',
  '<xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right"/></xf>',
  '<xf fontId="1" applyFont="1"/>',
  '<xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/>',
].join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const column = (i: number): string => (i < 26 ? "" : column(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
/** Excel cuenta los días desde el 30 de diciembre de 1899. */
const serial = (day: string) => Math.round((Date.parse(dayToDb(day)) - Date.UTC(1899, 11, 30, 12)) / 86_400_000);

function cell(value: Cell, ref: string): string {
  const text = (t: string, style: number) => `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(t).slice(0, 32_000)}</t></is></c>`;
  const number = (n: number | string, style: number) => `<c r="${ref}" s="${style}"><v>${n}</v></c>`;
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string") return text(value, STYLE.text);
  // Los centavos se escriben con sus dos decimales exactos, sin dividir
  if ("cents" in value) return number(`${value.cents < 0 ? "-" : ""}${Math.trunc(Math.abs(value.cents) / 100)}.${String(Math.abs(value.cents) % 100).padStart(2, "0")}`, value.bold ? STYLE.moneyBold : STYLE.money);
  if ("day" in value) return number(serial(value.day), STYLE.day);
  if ("count" in value) return number(value.count, STYLE.text);
  if ("percent" in value) return value.percent === null ? "" : number(value.percent / 100, STYLE.percent);
  if ("title" in value) return text(value.title, STYLE.title);
  if ("head" in value) return text(value.head, value.right ? STYLE.headRight : STYLE.head);
  return text(value.bold, STYLE.bold);
}

const sheetXml = ({ widths, rows, frozen }: Sheet) =>
  `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0" showGridLines="0">${frozen ? `<pane ySplit="${frozen}" topLeftCell="A${frozen + 1}" activePane="bottomLeft" state="frozen"/>` : ""}</sheetView></sheetViews><cols>${widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("")}</cols><sheetData>${rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cell(c, `${column(x)}${y + 1}`)).join("")}</row>`).join("")}</sheetData><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`;

export function workbook(sheets: Sheet[]): Buffer {
  const names = sheets.map((s) => escape(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31)));
  const files: Record<string, string> = {
    "[Content_Types].xml": `${XML}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${XML}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${XML}<Relationships xmlns="${PACKAGE}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": STYLES,
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s)));
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
}
