import { STATUSES } from "../billing";
import { labelStep, SERIES_COLORS, shortMoney, ticksFor } from "../chart";
import { dayToDb, formatDay, today } from "../days";
import { KINDS } from "../ledger";
import { formatAmount, formatMoney } from "../money";
import type { NamedEntry, Report, ReportLines } from "../report";
import { build, CONTENT, header, INK, label, LINE, MARGIN, RIGHT, room, rule, SOFT, type Doc } from "./render";

const FOOTER = "Reporte interno. Sale de lo registrado en el panel: no es un estado de cuenta del banco.";
/** Más de esto no se lee en papel: el detalle completo va en el Excel. */
const MAX_LINES = 300;

type Column = { head: string; width: number; right?: boolean };
const shortDay = (day: string) => day.split("-").reverse().join("/");
const percent = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)} %`);

function title(doc: Doc, y: number, text: string, color: string, needed = 70): number {
  const next = room(doc, y, needed);
  doc.font("display").fontSize(14).fillColor(color).text(text, MARGIN, next, { width: CONTENT });
  return doc.y + 8;
}

/** Tabla que repite su encabezado al pasar de página. Los anchos suman CONTENT. */
function table(doc: Doc, start: number, columns: Column[], rows: string[][], total?: string[]): number {
  const at = columns.map((_, i) => MARGIN + columns.slice(0, i).reduce((a, c) => a + c.width, 0));
  const inner = (c: Column, i: number) => c.width - (i === columns.length - 1 ? 0 : 10);
  const heads = (y: number) => {
    columns.forEach((c, i) => label(doc, c.head, at[i], y, { width: inner(c, i), align: c.right ? "right" : "left" }));
    rule(doc, y + 14, SOFT);
    return y + 20;
  };
  const line = (cells: string[], y: number, size: number) => {
    doc.font("body").fontSize(size).fillColor(INK);
    cells.forEach((text, i) => doc.text(text, at[i], y, { width: inner(columns[i], i), align: columns[i].right ? "right" : "left", lineGap: 1 }));
  };
  const heightOf = (cells: string[]) => {
    doc.font("body").fontSize(9);
    return Math.max(...cells.map((text, i) => doc.heightOfString(text || " ", { width: inner(columns[i], i), lineGap: 1 })));
  };
  let y = heads(start);
  for (const cells of rows) {
    const height = heightOf(cells);
    const next = room(doc, y, height + 8);
    y = next === y ? y : heads(next);
    line(cells, y, 9);
    y += height + 4;
    rule(doc, y);
    y += 5;
  }
  if (total) {
    y = room(doc, y, 20);
    line(total, y + 1, 10);
    y += 18;
  }
  return y + 16;
}

function figures(doc: Doc, y: number, values: [string, string][]): number {
  const width = CONTENT / values.length;
  values.forEach(([name, value], i) => {
    label(doc, name, MARGIN + i * width, y, { width: width - 10 });
    // Una cifra larga se achica para que no pase a la columna siguiente
    let size = 15;
    doc.font("body").fontSize(size);
    while (size > 9 && doc.widthOfString(value) > width - 10) doc.fontSize(--size);
    doc.fillColor(INK).text(value, MARGIN + i * width, y + 13, { width: width - 4, lineBreak: false });
  });
  return y + 46;
}

function chart(doc: Doc, start: number, series: Report["series"]): number {
  const height = 120;
  const y = room(doc, start, height + 50);
  let x = MARGIN;
  for (const [name, color] of [["Ingresos", SERIES_COLORS.income], ["Gastos", SERIES_COLORS.expense]] as const) {
    doc.roundedRect(x, y + 1, 8, 8, 2).fill(color);
    label(doc, name, x + 12, y);
    x += 70;
  }
  const top = y + 22;
  const left = MARGIN + 46;
  const width = RIGHT - left;
  const ticks = ticksFor(Math.max(...series.flatMap((s) => [s.income, s.expense])));
  const max = ticks.at(-1) || 1;
  for (const t of ticks) {
    const lineY = top + height - (t / max) * height;
    doc.moveTo(left, lineY).lineTo(RIGHT, lineY).lineWidth(0.5).strokeColor(LINE).stroke();
    label(doc, shortMoney(t), MARGIN, lineY - 5, { width: 40, align: "right" });
  }
  const slot = width / series.length;
  const bar = Math.min(16, (slot - 4) / 2);
  const step = labelStep(series.length, 16);
  series.forEach((s, i) => {
    const middle = left + slot * i + slot / 2;
    const draw = (value: number, barX: number, color: string) => value > 0 && doc.rect(barX, top + height - (value / max) * height, bar, (value / max) * height).fill(color);
    draw(s.income, middle - bar - 0.5, SERIES_COLORS.income);
    draw(s.expense, middle + 0.5, SERIES_COLORS.expense);
    if (i % step === 0) label(doc, s.label, middle - 25, top + height + 5, { width: 50, align: "center", lineBreak: false });
  });
  return top + height + 32;
}

const about = (e: NamedEntry) => [e.concept, [e.projectName, e.who].filter(Boolean).join(" · ")].filter(Boolean).join("\n");

export function renderReport(r: Report & { lines: ReportLines }, by: string): Promise<Buffer> {
  const all = !r.company;
  const issuer = r.company ? { name: r.company.name, brand: r.company.issuer.brand } : { name: "Todas las empresas" };
  return build(
    `Reporte de finanzas. ${issuer.name}. ${r.title}`,
    issuer,
    (doc, color) => {
      let y = header(doc, color, issuer, "Reporte de finanzas", r.title);
      label(doc, `Hecho el ${formatDay(dayToDb(today()))} por ${by}.${r.open ? " El periodo no ha terminado: puede cambiar." : ""}${r.inDollars ? " Los dólares se suman en pesos, a la tasa del día de cada movimiento." : ""}`, MARGIN, y, { width: CONTENT });
      y = figures(doc, doc.y + 14, [
        ["Ingresos cobrados", formatMoney(r.totals.income)],
        ["Gastos", formatMoney(r.totals.expense)],
        ["Resultado", formatMoney(r.totals.result)],
        ["Margen", percent(r.totals.margin)],
      ]);
      label(doc, `Aparte, los propietarios aportaron ${formatMoney(r.totals.contributed)} y retiraron ${formatMoney(r.totals.withdrawn)}.`, MARGIN, y, { width: CONTENT });
      y = doc.y + 20;

      if (r.series.length > 1 && r.totals.income + r.totals.expense > 0) y = chart(doc, y, r.series);

      if (all) {
        y = title(doc, y, "Por empresa", color);
        y = table(
          doc,
          y,
          [{ head: "Empresa", width: 174 }, { head: "Ingresos", width: 90, right: true }, { head: "Gastos", width: 90, right: true }, { head: "Resultado", width: 90, right: true }, { head: "Margen", width: 60, right: true }],
          r.companies.map((c) => [c.name, formatAmount(c.income), formatAmount(c.expense), formatAmount(c.result), percent(c.margin)]),
        );
      }
      for (const [name, rows] of [["Gastos por categoría", r.expenses], ["Ingresos por categoría", r.incomes]] as const) {
        if (rows.length === 0) continue;
        const total = rows.reduce((a, c) => a + c.total, 0);
        y = title(doc, y, name, color);
        y = table(doc, y, [{ head: "Categoría", width: 304 }, { head: "Parte", width: 80, right: true }, { head: "Total", width: 120, right: true }], rows.map((c) => [c.name, percent((c.total / total) * 100), formatAmount(c.total)]), ["Total", "", formatMoney(total)]);
      }
      if (r.projects.length > 0) {
        y = title(doc, y, "Proyectos, en este periodo", color);
        y = table(
          doc,
          y,
          [{ head: "Proyecto", width: 174 }, { head: "Ingresos", width: 90, right: true }, { head: "Gastos", width: 90, right: true }, { head: "Resultado", width: 90, right: true }, { head: "Margen", width: 60, right: true }],
          r.projects.map((p) => [all ? `${p.name}\n${p.company}` : p.name, formatAmount(p.income), formatAmount(p.expense), formatAmount(p.result), percent(p.margin)]),
        );
      }
      if (r.accounts.length > 0) {
        y = title(doc, y, all ? "Cuentas" : "Su parte en cada cuenta", color);
        y = table(
          doc,
          y,
          [{ head: "Cuenta", width: 134 }, { head: "Al empezar", width: 95, right: true }, { head: "Entró", width: 90, right: true }, { head: "Salió", width: 90, right: true }, { head: "Al terminar", width: 95, right: true }],
          r.accounts.map((a) => [a.name, formatMoney(a.opening, a.currency), formatAmount(a.entered), formatAmount(a.left), formatMoney(a.closing, a.currency)]),
        );
      }
      if (r.owed.length > 0) {
        y = title(doc, y, "Por cobrar al terminar", color);
        y = table(
          doc,
          y,
          [{ head: "Factura", width: 90 }, { head: "Cliente", width: 164 }, { head: "Vence", width: 70 }, { head: "Estado", width: 80 }, { head: "Pendiente", width: 100, right: true }],
          r.owed.map((f) => [f.number, `${f.client}\n${f.concept}`, f.due ? shortDay(f.due) : "—", STATUSES[f.status].label, formatMoney(f.left, f.currency)]),
        );
      }
      if (r.owing.length > 0) {
        y = title(doc, y, "Por pagar al terminar", color);
        y = table(
          doc,
          y,
          [{ head: "Proveedor", width: 254 }, { head: "Vence", width: 70 }, { head: "Estado", width: 80 }, { head: "Pendiente", width: 100, right: true }],
          r.owing.map((p) => [`${p.supplier}\n${p.concept}`, p.due ? shortDay(p.due) : "—", STATUSES[p.status].label, formatMoney(p.left, p.currency)]),
        );
      }
      if (r.debts.length > 0) {
        y = title(doc, y, "Entre empresas al terminar", color);
        y = table(doc, y, [{ head: "Debe", width: 192 }, { head: "Le debe a", width: 192 }, { head: "Monto", width: 120, right: true }], r.debts.map((d) => [d.debtor, d.creditor, formatMoney(d.amount)]));
      }

      const detail = r.lines.results;
      const long = r.period.kind === "ano" || detail.length > MAX_LINES;
      if (detail.length > 0) {
        y = title(doc, y, "Ingresos y gastos, uno por uno", color);
        if (long) label(doc, `Son ${detail.length}: la lista completa está en el Excel de este mismo reporte.`, MARGIN, y, { width: CONTENT });
        else
          table(
            doc,
            y,
            [{ head: "Fecha", width: 62 }, { head: "Concepto", width: 200 }, { head: all ? "Empresa y categoría" : "Categoría", width: 142 }, { head: "Monto RD$", width: 100, right: true }],
            detail.map((e) => [shortDay(e.day), about(e), [all ? e.companyName : "", e.categoryName, e.pending ? "Por aprobar" : ""].filter(Boolean).join("\n"), `${e.kind === "gasto" ? "− " : "+ "}${formatAmount(Math.abs(e.amount))}`]),
          );
      } else label(doc, `Sin ${KINDS.ingreso.label.toLowerCase()}s ni ${KINDS.gasto.label.toLowerCase()}s en este periodo.`, MARGIN, y, { width: CONTENT });
    },
    { footer: FOOTER },
  );
}
