import { Zip, ZipPassThrough, strToU8 } from "fflate";
import type { Payload } from "payload";
import type { Documento } from "@/payload-types";
import { readPrivateFile } from "../privateStorage";
import { METHOD_LABELS } from "./billing";
import { dayToDb } from "./days";
import { toBase } from "./money";
import type { Period } from "./period";
import { reportFileName, type NamedEntry, type Report, type ReportLines } from "./report";
import { reportWorkbook } from "./reportSheets";
import { workbook, type Cell } from "./xlsx";

// Lo que se le entrega al contador de una empresa: los datos de cada comprobante
// y los archivos. No calcula impuestos ni llena formularios de la DGII.

const all = { depth: 1, overrideAccess: true, pagination: false } as const;
const plain = (text: string) => text.normalize("NFD").replace(/[^\w .-]/g, "").replace(/\s+/g, " ").trim().slice(0, 50);
const head = (...names: string[]): Cell[] => names.map((n) => ({ head: n.replace("→", ""), right: n.endsWith("→") }));
const files = (value: unknown[] | null | undefined) => (value ?? []).filter((d): d is Documento => Boolean(d) && typeof d === "object" && "filename" in (d as object));
const extension = (d: Documento) => /\.\w+$/.exec(d.filename ?? "")?.[0] ?? "";

type Packed = { name: string; read: () => Promise<Uint8Array | null> };

export async function accountantFiles(payload: Payload, report: Report & { lines: ReportLines }, pdf: Uint8Array): Promise<{ name: string; list: Packed[] }> {
  const { company, period } = report as Report & { company: NonNullable<Report["company"]>; period: Period };
  const ids = [...new Set([...report.lines.results, ...report.lines.cash].map((e) => e.movement))];
  const [movements, invoices] = await Promise.all([
    payload.find({ collection: "movimientos", where: { id: { in: ids } }, ...all, depth: 2 }).then((r) => new Map(r.docs.map((m) => [m.id, m]))),
    payload.find({ collection: "facturas", where: { company: { equals: company.id }, state: { equals: "emitida" }, date: { greater_than_equal: dayToDb(period.from), less_than_equal: dayToDb(period.to) } }, sort: "number", ...all }).then((r) => r.docs),
  ]);

  // El nombre dice a qué fila del Excel corresponde: fecha, movimiento y proveedor
  const names = new Map<number, string[]>();
  const list: Packed[] = [];
  const read = (d: Documento) => async () => (d.filename ? readPrivateFile(d.filename) : null);
  for (const e of report.lines.results.filter((x) => x.kind === "gasto")) {
    if (names.has(e.movement)) continue;
    const m = movements.get(e.movement);
    const payable = m?.payable && typeof m.payable === "object" ? m.payable : null;
    const docs = [...new Map([...files(m?.documents), ...files(payable?.documents)].map((d) => [d.id, d])).values()];
    names.set(
      e.movement,
      docs.map((d, i) => {
        const name = `${e.day} ${e.movement}${docs.length > 1 ? `-${i + 1}` : ""} ${plain(e.who || e.concept)}${extension(d)}`;
        list.push({ name: `Recibos/${name}`, read: read(d) });
        return name;
      }),
    );
  }
  for (const f of invoices) if (f.pdf && typeof f.pdf === "object") list.push({ name: `Facturas internas/${f.number}.pdf`, read: read(f.pdf) });

  const party = (e: NamedEntry): { taxId?: string | null } | null => {
    const m = movements.get(e.movement);
    const p = e.kind === "gasto" ? m?.supplier : m?.client;
    return p && typeof p === "object" ? p : null;
  };
  const method = (e: NamedEntry) => {
    const value = movements.get(e.movement)?.method;
    return value ? METHOD_LABELS[value] : "";
  };
  const top = (title: string, note: string): Cell[][] => [[{ title }], [`${company.name}. ${report.title}. ${note}`], []];
  const costs = report.lines.results.filter((e) => e.kind === "gasto");
  const incomes = report.lines.results.filter((e) => e.kind === "ingreso");
  const total = (rows: NamedEntry[], sign: 1 | -1): Cell => ({ cents: 0 + sign * rows.reduce((t, e) => t + e.amount, 0), bold: true });
  const book = workbook([
    {
      name: "Compras y gastos",
      frozen: 4,
      widths: [13, 30, 18, 20, 38, 24, 26, 18, 18, 20, 20, 12, 44],
      rows: [
        ...top("Compras y gastos", "Montos en RD$. Si un comprobante se repartió entre empresas o proyectos, cada fila lleva su parte y repite el total y el ITBIS del comprobante completo."),
        head("Fecha", "Proveedor", "RNC o cédula", "NCF o comprobante", "Concepto", "Categoría", "Proyecto", "Forma de pago", "Monto de la fila→", "Total del comprobante→", "ITBIS del comprobante→", "Movimiento", "Archivo"),
        ...costs.map((e): Cell[] => {
          const m = movements.get(e.movement);
          const sign = e.reversal ? -1 : 1;
          return [{ day: e.day }, e.who, party(e)?.taxId, e.document, e.concept, e.categoryName, e.projectName, method(e), { cents: e.amount }, { cents: sign * toBase(e.original.amount, e.original.rate) }, m?.tax ? { cents: sign * toBase(m.tax, m.rate) } : null, { count: e.movement }, names.get(e.movement)?.join("\n") || "Falta"];
        }),
        [null, { bold: "Total" }, null, null, null, null, null, null, total(costs, 1)],
      ],
    },
    {
      name: "Cobros",
      frozen: 4,
      widths: [13, 30, 18, 22, 38, 24, 26, 18, 18, 12],
      rows: [
        ...top("Cobros", "Montos en RD$. Los números son de documentos internos, no comprobantes fiscales."),
        head("Fecha", "Cliente", "RNC o cédula", "Factura o recibo interno", "Concepto", "Categoría", "Proyecto", "Forma de pago", "Monto→", "Movimiento"),
        ...incomes.map((e): Cell[] => [{ day: e.day }, e.who, party(e)?.taxId, e.document, e.concept, e.categoryName, e.projectName, method(e), { cents: 0 - e.amount }, { count: e.movement }]),
        [null, { bold: "Total" }, null, null, null, null, null, null, total(incomes, -1)],
      ],
    },
    {
      name: "Propietarios",
      frozen: 4,
      widths: [13, 30, 14, 38, 28, 18, 12],
      rows: [
        ...top("Aportes y retiros de los propietarios", "Montos en RD$. No son ingresos ni gastos."),
        head("Fecha", "Propietario", "Tipo", "Concepto", "Cuenta", "Monto→", "Movimiento"),
        ...report.lines.cash.filter((e) => e.kind === "aporte" || e.kind === "retiro").map((e): Cell[] => [{ day: e.day }, e.who, e.kind === "aporte" ? "Aporte" : "Retiro", e.concept, e.accountName, { cents: e.kind === "aporte" ? e.amount : 0 - e.amount }, { count: e.movement }]),
      ],
    },
  ]);
  const ready = (data: Uint8Array) => async () => data;
  return {
    name: `Contador ${plain(company.name)} ${period.from.slice(0, 7)}.zip`,
    list: [{ name: `Para el contador ${period.from.slice(0, 7)}.xlsx`, read: ready(book) }, { name: reportFileName(report, "pdf"), read: ready(pdf) }, { name: reportFileName(report, "xlsx"), read: ready(reportWorkbook(report)) }, ...list],
  };
}

/** Un archivo a la vez, según se va descargando: los recibos de un mes no caben juntos en memoria. */
export function zipStream(list: Packed[]): ReadableStream<Uint8Array> {
  let next = 0;
  const missing: string[] = [];
  let zip: Zip;
  const add = (name: string, data: Uint8Array) => {
    // Las fotos y los PDF ya vienen comprimidos
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(data, true);
  };
  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        zip = new Zip((error, chunk, final) => {
          if (error) return controller.error(error);
          if (chunk.length) controller.enqueue(chunk);
          if (final) controller.close();
        });
      },
      async pull() {
        for (let item = list[next++]; item; item = list[next++]) {
          const data = await item.read().catch(() => null);
          if (data) return add(item.name, data);
          missing.push(item.name);
        }
        if (missing.length) add("LEER - archivos que faltan.txt", strToU8(`No se pudieron leer estos archivos. Ábrelos desde el panel:\n\n${missing.join("\n")}\n`));
        zip.end();
      },
    },
    { highWaterMark: 0 },
  );
}
