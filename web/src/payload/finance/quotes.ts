import type { PayloadRequest } from "payload";
import type { Cotizacione } from "@/payload-types";
import { recordAudit } from "../audit/record";
import { QUOTE_TITLE } from "./billing";
import { billData, longText, numberFor, snapshotOf } from "./bills";
import { dayToDb, formatDay } from "./days";
import { keepEmail, mailPdf, recipient, storePdf } from "./files";
import { atomic, financeError, idOf, lockRow, once, personName, projectOf, reasonOf, requireFinance, textOf, type Input } from "./input";
import { BASE, formatMoney } from "./money";
import { renderQuote } from "./pdf/quote";
import type { BillSnapshot } from "./pdf/render";

// Una cotización no mueve dinero ni entra en el libro ni en los reportes: es una
// propuesta. Aprobada, de ella salen una o varias facturas, sin pasar de su total.

async function lockQuote(req: PayloadRequest, value: unknown): Promise<Cotizacione> {
  const id = idOf(Number(idOf(value) ?? value));
  if (!id) throw financeError("No se encontró la cotización.", 404);
  await lockRow(req, "cotizaciones", id);
  const doc = await req.payload.findByID({ collection: "cotizaciones", id, depth: 0, disableErrors: true, overrideAccess: true, req });
  if (!doc) throw financeError("No se encontró la cotización.", 404);
  return doc;
}

const change = (req: PayloadRequest, id: number, data: Partial<Cotizacione>) => req.payload.update({ collection: "cotizaciones", id, data, depth: 0, overrideAccess: true, req });
const describe = (q: Pick<Cotizacione, "number" | "total" | "currency">) => `${q.number ?? "Borrador"}, por ${formatMoney(q.total, q.currency)}`;

async function billedOf(req: PayloadRequest, quote: number, except?: number) {
  const { docs } = await req.payload.find({ collection: "facturas", where: { quote: { equals: quote }, state: { equals: "emitida" } }, pagination: false, depth: 0, overrideAccess: true, req });
  return docs.reduce((a, f) => (f.id === except ? a : a + f.total), 0);
}

/** Aparta la cotización: dos facturas a la vez no pueden pasarse de lo aprobado. */
export async function checkQuote(req: PayloadRequest, value: unknown, invoice: { id?: number; company: unknown; currency: Cotizacione["currency"]; total: number }) {
  const quote = await lockQuote(req, value);
  if (quote.state !== "aprobada") throw financeError("La cotización de esta factura no está aprobada.", 409);
  if (idOf(quote.company) !== idOf(invoice.company) || quote.currency !== invoice.currency) throw financeError(`La factura debe tener la misma empresa y moneda que la cotización ${quote.number}.`, 409);
  const left = quote.total - (await billedOf(req, quote.id, invoice.id));
  if (invoice.total > left) throw financeError(left > 0 ? `De la cotización ${quote.number} quedan ${formatMoney(left, quote.currency)} por facturar.` : `La cotización ${quote.number} ya se facturó completa.`, 409);
}

const quoteData = async (req: PayloadRequest, input: Input) => ({ ...(await billData(req, input)), deliveryTime: textOf(input.deliveryTime, 120) });

/** Lo aprobado de un proyecto, en pesos. Nada, si alguna está en dólares: no se inventa una tasa. */
async function approvedFor(req: PayloadRequest, project: number): Promise<number | null> {
  const { docs } = await req.payload.find({ collection: "cotizaciones", where: { project: { equals: project }, state: { equals: "aprobada" } }, pagination: false, depth: 0, overrideAccess: true, req });
  return docs.some((q) => q.currency !== BASE) ? null : docs.reduce((a, q) => a + q.total, 0);
}
/**
 * El precio acordado del proyecto sigue a sus cotizaciones aprobadas, para no
 * copiarlo a mano. Si alguien escribió otro precio, ese manda y no se toca.
 */
async function withProjectPrice<T>(req: PayloadRequest, value: unknown, work: () => Promise<T>): Promise<T> {
  const id = idOf(value);
  if (!id) return work();
  await lockRow(req, "proyectos_clientes", id);
  const before = await approvedFor(req, id);
  const result = await work();
  const after = await approvedFor(req, id);
  const project = await req.payload.findByID({ collection: "proyectos-clientes", id, depth: 0, overrideAccess: true, req });
  const ours = project.price == null || project.price === before;
  if (ours && after !== null && (after || null) !== (project.price ?? null)) await req.payload.update({ collection: "proyectos-clientes", id, data: { price: after || null }, depth: 0, overrideAccess: true, req });
  return result;
}
const newDraft = async (req: PayloadRequest, input: Input, clientKey: string, replaces: number | null) =>
  req.payload.create({ collection: "cotizaciones", data: { ...(await quoteData(req, input)), state: "borrador", clientKey, replaces, createdByName: personName(req) }, depth: 0, overrideAccess: true, req });

export async function saveQuote(req: PayloadRequest, id: unknown, input: Input): Promise<Cotizacione> {
  requireFinance(req);
  if (!id) return once(req, "cotizaciones", input, (clientKey) => newDraft(req, input, clientKey, null));
  return atomic(req, async () => {
    const doc = await lockQuote(req, id);
    if (doc.state !== "borrador") throw financeError("Esta cotización ya se emitió: corrígela.", 409);
    return change(req, doc.id, await quoteData(req, input));
  });
}

async function issueDoc(req: PayloadRequest, doc: Cotizacione): Promise<Cotizacione> {
  const { day, number } = await numberFor(req, doc, "cotizacion");
  const snapshot = await snapshotOf(req, { ...doc, date: dayToDb(day) }, number);
  const pdf = await storePdf(req, `${QUOTE_TITLE} ${number}.pdf`, await renderQuote(snapshot));
  const issued = await change(req, doc.id, { state: "emitida", number, date: dayToDb(day), snapshot: snapshot as unknown as Record<string, unknown>, pdf, issuedByName: personName(req), issuedAt: new Date().toISOString() });
  await recordAudit(req, { action: "crear", collection: "cotizaciones", docId: doc.id, title: number, summary: `Emitió la cotización ${describe(issued)}, a ${doc.clientName}.` });
  return issued;
}

export async function issueQuote(req: PayloadRequest, id: unknown) {
  requireFinance(req);
  return atomic(req, async () => {
    const doc = await lockQuote(req, id);
    if (doc.state === "borrador") return issueDoc(req, doc);
    if (doc.state === "anulada") throw financeError("Esta cotización está anulada.", 409);
    return doc;
  });
}

export async function discardQuote(req: PayloadRequest, id: unknown) {
  requireFinance(req);
  await atomic(req, async () => {
    const doc = await lockQuote(req, id);
    if (doc.state !== "borrador") throw financeError("Una cotización emitida no se borra: anúlala.", 409);
    await req.payload.delete({ collection: "cotizaciones", id: doc.id, depth: 0, overrideAccess: true, req });
  });
}

/** Ya facturada, la respuesta del cliente no cambia: primero se anulan sus facturas. */
async function unbilled(req: PayloadRequest, id: unknown) {
  const doc = await lockQuote(req, id);
  if (doc.state === "borrador") throw financeError("Todavía es un borrador: emítela primero.", 409);
  if (doc.state === "anulada") throw financeError("Esta cotización está anulada.", 409);
  if ((await billedOf(req, doc.id)) > 0) throw financeError("Ya tiene facturas. Anúlalas primero.", 409);
  return doc;
}

/** Lo que respondió el cliente. Puede cambiar de idea mientras no se haya facturado. */
export async function answerQuote(req: PayloadRequest, id: unknown, answer: "aprobada" | "rechazada", input: Input) {
  requireFinance(req);
  return atomic(req, async () => {
    const before = await lockQuote(req, id);
    if (before.state === answer) return before;
    const doc = await unbilled(req, id);
    const note = longText(input.reason, 300);
    // Aprobada, ya es un trabajo: se abre su proyecto en el mismo paso, si se pidió
    const project = idOf(doc.project) ?? (answer === "aprobada" ? await projectOf(req, { projectName: input.projectName }, idOf(doc.company)!, idOf(doc.client)) : null);
    const answered = await withProjectPrice(req, project, () => change(req, doc.id, { project, state: answer, answeredByName: personName(req), answeredAt: new Date().toISOString(), answerNote: note }));
    await recordAudit(req, { action: "modificar", collection: "cotizaciones", docId: doc.id, title: doc.number, summary: `La marcó como ${answer}: ${describe(doc)}.${note ? ` ${note}` : ""}` });
    return answered;
  });
}

async function voidDoc(req: PayloadRequest, doc: Cotizacione, reason: string, replacedBy: number | null = null) {
  await withProjectPrice(req, doc.project, () => change(req, doc.id, { state: "anulada", voidedByName: personName(req), voidedAt: new Date().toISOString(), voidReason: reason, replacedBy }));
  await recordAudit(req, { action: "anular", collection: "cotizaciones", docId: doc.id, title: doc.number, summary: `${describe(doc)}. Motivo: ${reason}` });
}

export async function voidQuote(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  await atomic(req, async () => voidDoc(req, await unbilled(req, id), reason));
}

/** Otra versión con número nuevo. La anterior queda en el historial, para saber qué se le ofreció antes. */
export async function correctQuote(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  return once(req, "cotizaciones", input, async (clientKey) => {
    const original = await unbilled(req, id);
    const issued = await issueDoc(req, await newDraft(req, input, clientKey, original.id));
    await voidDoc(req, original, reason, issued.id);
    return issued;
  });
}

export async function sendQuote(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const to = recipient(input);
  const doc = await req.payload.findByID({ collection: "cotizaciones", id: Number(id), depth: 1, disableErrors: true, overrideAccess: true, req });
  if (!doc || !doc.number || doc.state === "anulada" || typeof doc.company !== "object") throw financeError("Solo se envía una cotización emitida.", 409);
  const s = doc.snapshot as unknown as BillSnapshot;
  await mailPdf(req, {
    to,
    pdf: doc.pdf,
    company: doc.company,
    title: `${QUOTE_TITLE} ${doc.number}`,
    filename: `${QUOTE_TITLE} ${doc.number}.pdf`,
    summary: `Te enviamos la cotización de «${s.concept}», por ${formatMoney(s.total, s.currency)}${s.dueDate ? `, válida hasta el ${formatDay(s.dueDate)}` : ""}.`,
  });
  await keepEmail(req, doc.client, to);
  await change(req, doc.id, { lastSentTo: to, lastSentAt: new Date().toISOString() });
  await recordAudit(req, { action: "modificar", collection: "cotizaciones", docId: doc.id, title: doc.number, summary: `La envió por correo a ${to}.` });
}

export async function previewQuote(req: PayloadRequest, id: unknown): Promise<Buffer> {
  requireFinance(req);
  const doc = await req.payload.findByID({ collection: "cotizaciones", id: Number(id), depth: 0, disableErrors: true, overrideAccess: true, req });
  if (!doc || doc.state !== "borrador") throw financeError("No se encontró el borrador.", 404);
  return renderQuote(await snapshotOf(req, doc, "Sin número"), true);
}
