import { sql } from "@payloadcms/db-postgres/drizzle";
import type { Payload, PayloadRequest } from "payload";
import { recordAudit } from "../audit/record";
import { isDirection } from "../roles";
import { dayToDb, financeStart, formatMonth, isMonth, shiftMonth, today } from "./days";
import { storePdf } from "./files";
import { active, atomic, financeError, idOf, personName, reasonOf, requireFinance, session, type Input } from "./input";
import { formatMoney } from "./money";
import { renderReport } from "./pdf/report";
import { monthDays } from "./period";
import { buildReport, reportFileName } from "./report";

// Un mes cerrado no cambia: ni movimientos nuevos con esa fecha ni anulaciones
// que lo toquen. Cada empresa cierra los suyos en orden, así que basta saber cuál
// fue el último. Si se reabre uno, tiene que ser ese último.

const all = { depth: 0, overrideAccess: true } as const;

/** El último mes cerrado de una empresa: "2027-01". */
export async function lastClosed(payload: Payload, company: number, req?: PayloadRequest): Promise<string | null> {
  const { docs } = await payload.find({ collection: "cierres", where: { company: { equals: company }, state: { equals: "cerrado" } }, sort: "-month", limit: 1, ...all, req });
  return docs[0]?.month ?? null;
}
/** Para avisar en una pantalla. Al guardar se comprueba otra vez, con el turno tomado. */
export async function isClosed(payload: Payload, companies: number[], day: string) {
  const last = await Promise.all([...new Set(companies)].map((c) => lastClosed(payload, c)));
  return last.some((month) => month !== null && day.slice(0, 7) <= month);
}
/** El que toca cerrar ahora. */
export const nextToClose = (last: string | null) => (last ? shiftMonth(last, 1) : financeStart().slice(0, 7));
export const hasEnded = (month: string) => monthDays(month).to < today();

/**
 * Quien registra comparte el turno; quien cierra lo pide para sí. Así un cierre
 * espera a los movimientos que se están guardando y ninguno entra después.
 */
const turn = async (req: PayloadRequest, company: number, kind: "registrar" | "cerrar") => {
  const db = await session(req);
  await db.execute(kind === "cerrar" ? sql`SELECT pg_advisory_xact_lock(hashtext('cierres'), ${company})` : sql`SELECT pg_advisory_xact_lock_shared(hashtext('cierres'), ${company})`);
};

/** La primera de esas empresas que ya cerró el mes de ese día. */
export async function closedFor(req: PayloadRequest, companies: number[], day: string): Promise<{ company: number; month: string } | null> {
  const month = day.slice(0, 7);
  for (const company of [...new Set(companies)].sort((a, b) => a - b)) {
    await turn(req, company, "registrar");
    const last = await lastClosed(req.payload, company, req);
    if (last && month <= last) return { company, month };
  }
  return null;
}
export async function requireOpen(req: PayloadRequest, companies: number[], day: string) {
  const closed = await closedFor(req, companies, day);
  if (!closed) return;
  const company = await req.payload.findByID({ collection: "empresas", id: closed.company, ...all, req });
  throw financeError(`${company.name} ya cerró ${formatMonth(closed.month)}. Usa una fecha posterior.`, 409, { code: "mes-cerrado" });
}

const requireDirection = (req: PayloadRequest) => {
  requireFinance(req);
  if (!isDirection(req.user)) throw financeError("Solo un propietario puede cerrar o reabrir un mes.", 403);
};

export async function closeMonth(req: PayloadRequest, input: Input) {
  requireDirection(req);
  if (!isMonth(input.month)) throw financeError("Escoge el mes.");
  const month = input.month;
  const company = await active(req, "empresas", input.company, "la empresa");
  return atomic(req, async () => {
    await turn(req, company.id, "cerrar");
    const next = nextToClose(await lastClosed(req.payload, company.id, req));
    if (month < next) throw financeError(`${formatMonth(month)} ya está cerrado.`, 409);
    if (month > next) throw financeError(`Cierra primero ${formatMonth(next)}: los meses se cierran en orden.`, 409);
    if (!hasEnded(month)) throw financeError("Ese mes no ha terminado.");
    const report = await buildReport(req.payload, { kind: "mes", ...monthDays(month) }, company.id);
    if (report.unapproved.count > 0) throw financeError(`${report.unapproved.count === 1 ? "Queda 1 gasto por aprobar" : `Quedan ${report.unapproved.count} gastos por aprobar`} en ese mes. Hay que aprobarlos o anularlos antes de cerrar.`, 409);
    const name = personName(req);
    const pdf = await storePdf(req, reportFileName(report, "pdf"), await renderReport(report, name));
    const { income, expense, result, contributed, withdrawn } = report.totals;
    const doc = await req.payload.create({
      collection: "cierres",
      data: { company: company.id, month, state: "cerrado", income, expense, result, contributed, withdrawn, pdf, closedByName: name, closedAt: new Date().toISOString() },
      ...all,
      req,
    });
    await recordAudit(req, { action: "crear", collection: "cierres", docId: doc.id, title: `${report.company!.name}, ${formatMonth(month)}`, summary: `Cerró el mes. Ingresos ${formatMoney(income)}, gastos ${formatMoney(expense)}, resultado ${formatMoney(result)}.` });
    return doc;
  });
}

export async function reopenMonth(req: PayloadRequest, value: unknown, input: Input) {
  requireDirection(req);
  const reason = reasonOf(input);
  const id = idOf(Number(value));
  return atomic(req, async () => {
    const find = () => (id ? req.payload.findByID({ collection: "cierres", id, disableErrors: true, ...all, req }) : null);
    const company = idOf((await find())?.company);
    if (!company) throw financeError("No se encontró el cierre.", 404);
    await turn(req, company, "cerrar");
    // Otra vez, ya con el turno: la otra persona pudo reabrirlo
    const doc = (await find())!;
    if (doc.state !== "cerrado") throw financeError("Ese mes ya se reabrió.", 409);
    const last = await lastClosed(req.payload, company, req);
    if (doc.month !== last) throw financeError(`Reabre primero ${formatMonth(last!)}: los meses se reabren desde el último.`, 409);
    const name = personName(req);
    await req.payload.update({ collection: "cierres", id: doc.id, data: { state: "reabierto", reopenedByName: name, reopenedAt: new Date().toISOString(), reopenReason: reason }, ...all, req });
    await recordAudit(req, { action: "modificar", collection: "cierres", docId: doc.id, title: formatMonth(doc.month), summary: `Reabrió el mes. Motivo: ${reason}` });
    return doc;
  });
}

/** Con qué fecha se escribe una anulación: la del movimiento o, si ese mes ya cerró, hoy. */
export async function reversalDate(req: PayloadRequest, companies: number[], day: string) {
  return dayToDb((await closedFor(req, companies, day)) ? today() : day);
}
