import type { PayloadRequest } from "payload";
import type { Factura } from "@/payload-types";
import { recordAudit } from "../audit/record";
import { INVOICE_TITLE } from "./billing";
import { billData, numberFor, snapshotOf } from "./bills";
import { dayToDb, dbToDay, financeStart, formatDay, today } from "./days";
import { keepEmail, mailPdf, recipient, storePdf } from "./files";
import { atomic, financeError, idOf, isCents, lockRow, once, personName, reasonOf, requireFinance, type Input } from "./input";
import { formatMoney } from "./money";
import { renderInvoice, type BillSnapshot } from "./pdf/render";
import { checkQuote } from "./quotes";

export async function lockInvoice(req: PayloadRequest, value: unknown): Promise<Factura> {
  const id = idOf(Number(value));
  if (!id) throw financeError("No se encontró la factura.", 404);
  await lockRow(req, "facturas", id);
  const doc = await req.payload.findByID({ collection: "facturas", id, depth: 0, disableErrors: true, overrideAccess: true, req });
  if (!doc) throw financeError("No se encontró la factura.", 404);
  return doc;
}

const change = (req: PayloadRequest, id: number, data: Partial<Factura>) => req.payload.update({ collection: "facturas", id, data, depth: 0, overrideAccess: true, req });

/** Los cobros vigentes de una factura, del primero al último. */
export async function paymentsOf(req: PayloadRequest, invoice: number) {
  const { docs } = await req.payload.find({ collection: "movimientos", where: { invoice: { equals: invoice }, state: { not_equals: "anulado" } }, sort: ["date", "id"], pagination: false, depth: 0, overrideAccess: true, req });
  return docs;
}
const paidOf = async (req: PayloadRequest, invoice: number) => (await paymentsOf(req, invoice)).reduce((a, m) => a + (m.applied ?? 0), 0);

const describe = (f: Pick<Factura, "number" | "total" | "currency">) => `${f.number ?? "Borrador"}, por ${formatMoney(f.total, f.currency)}`;

export async function saveInvoice(req: PayloadRequest, id: unknown, input: Input): Promise<Factura> {
  requireFinance(req);
  if (!id) return once(req, "facturas", input, async (clientKey) => newDraft(req, input, clientKey, null));
  return atomic(req, async () => {
    const doc = await lockInvoice(req, id);
    if (doc.state !== "borrador") throw financeError("Esta factura ya se emitió: corrígela o anúlala.", 409);
    const data = await billData(req, input);
    if (doc.quote) await checkQuote(req, doc.quote, { ...data, id: doc.id });
    return change(req, doc.id, data);
  });
}

async function newDraft(req: PayloadRequest, input: Input, clientKey: string, original: Factura | null) {
  const data = await billData(req, input);
  // La corregida sigue siendo de la misma cotización: ocupa el lugar de la original
  const quote = original ? idOf(original.quote) : idOf(input.quote);
  if (quote) await checkQuote(req, quote, { ...data, id: original?.id });
  return req.payload.create({ collection: "facturas", data: { ...data, quote, state: "borrador", clientKey, replaces: original?.id ?? null, createdByName: personName(req) }, depth: 0, overrideAccess: true, req });
}

/** Asigna el número, congela los datos y guarda el PDF. A partir de aquí nada la altera. */
async function issueDoc(req: PayloadRequest, doc: Factura): Promise<Factura> {
  if ((doc.date ? dbToDay(doc.date) : today()) < financeStart()) throw financeError(`El registro empieza el ${formatDay(dayToDb(financeStart()))}: la fecha no puede ser anterior.`);
  // Al corregir, la original todavía cuenta como emitida: se descuenta
  if (doc.quote) await checkQuote(req, doc.quote, { ...doc, id: idOf(doc.replaces) ?? doc.id });
  const { day, number } = await numberFor(req, doc, "factura");
  const snapshot = await snapshotOf(req, { ...doc, date: dayToDb(day) }, number);
  const pdf = await storePdf(req, `${INVOICE_TITLE} ${number}.pdf`, await renderInvoice(snapshot));
  const issued = await change(req, doc.id, { state: "emitida", number, date: dayToDb(day), snapshot: snapshot as unknown as Record<string, unknown>, pdf, issuedByName: personName(req), issuedAt: new Date().toISOString() });
  await recordAudit(req, { action: "crear", collection: "facturas", docId: doc.id, title: number, summary: `Emitió ${describe(issued)}, a ${doc.clientName}.` });
  return issued;
}

export async function issueInvoice(req: PayloadRequest, id: unknown) {
  requireFinance(req);
  return atomic(req, async () => {
    const doc = await lockInvoice(req, id);
    if (doc.state === "emitida") return doc;
    if (doc.state === "anulada") throw financeError("Esta factura está anulada.", 409);
    return issueDoc(req, doc);
  });
}

/** Un borrador no tiene número ni salió de aquí: se puede borrar. */
export async function discardInvoice(req: PayloadRequest, id: unknown) {
  requireFinance(req);
  await atomic(req, async () => {
    const doc = await lockInvoice(req, id);
    if (doc.state !== "borrador") throw financeError("Una factura emitida no se borra: anúlala.", 409);
    await req.payload.delete({ collection: "facturas", id: doc.id, depth: 0, overrideAccess: true, req });
  });
}

async function voidDoc(req: PayloadRequest, doc: Factura, reason: string) {
  await change(req, doc.id, { state: "anulada", voidedByName: personName(req), voidedAt: new Date().toISOString(), voidReason: reason });
  await recordAudit(req, { action: "anular", collection: "facturas", docId: doc.id, title: doc.number, summary: `${describe(doc)}. Motivo: ${reason}` });
}

export async function voidInvoice(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  await atomic(req, async () => {
    const doc = await lockInvoice(req, id);
    if (doc.state !== "emitida") throw financeError(doc.state === "anulada" ? "Esta factura ya estaba anulada." : "Es un borrador: bórralo.", 409);
    const paid = await paidOf(req, doc.id);
    if (paid > 0) throw financeError(`Tiene ${formatMoney(paid, doc.currency)} cobrados. Anula primero esos cobros, o corrige la factura para conservarlos.`, 409);
    await voidDoc(req, doc, reason);
  });
}

/** Anula la emitida y emite otra en su lugar, con número nuevo. Los cobros pasan a la nueva. */
export async function correctInvoice(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  return once(req, "facturas", input, async (clientKey) => {
    const original = await lockInvoice(req, id);
    if (original.state !== "emitida") throw financeError("Solo se corrige una factura emitida.", 409);
    const payments = await paymentsOf(req, original.id);
    const draft = await newDraft(req, input, clientKey, original);
    if (payments.length > 0) {
      const paid = payments.reduce((a, m) => a + (m.applied ?? 0), 0);
      // Los cobros ya están en el libro con su empresa, su proyecto y su moneda
      if (idOf(draft.company) !== idOf(original.company) || idOf(draft.project) !== idOf(original.project) || draft.currency !== original.currency) throw financeError("Ya tiene cobros: no se puede cambiar la empresa, el proyecto ni la moneda.", 409);
      if (draft.total < paid) throw financeError(`Ya se cobraron ${formatMoney(paid, original.currency)}: el total no puede ser menor.`, 409);
    }
    const issued = await issueDoc(req, draft);
    for (const m of payments) await req.payload.update({ collection: "movimientos", id: m.id, data: { invoice: issued.id }, depth: 0, overrideAccess: true, req });
    await voidDoc(req, original, reason);
    await change(req, original.id, { replacedBy: issued.id });
    return issued;
  });
}

/** Lo que falta por cobrar, con la factura apartada: dos cobros a la vez no pueden pasarse del total. */
export async function applyTo(req: PayloadRequest, value: unknown, payment: { company: number; amount: number; currency: Factura["currency"]; applied: unknown }) {
  const invoice = await lockInvoice(req, value);
  if (invoice.state !== "emitida") throw financeError(invoice.state === "anulada" ? "Esa factura está anulada." : "Esa factura todavía es un borrador: emítela primero.", 409);
  if (idOf(invoice.company) !== payment.company) throw financeError("La factura es de otra empresa.");
  const applied = invoice.currency === payment.currency ? payment.amount : payment.applied;
  if (!isCents(applied)) throw financeError(`La factura está en otra moneda: escribe cuánto abona en ${invoice.currency === "USD" ? "dólares" : "pesos"}.`);
  const left = invoice.total - (await paidOf(req, invoice.id));
  if (left <= 0) throw financeError("Esa factura ya está pagada.", 409);
  if (applied > left) throw financeError(`A la factura ${invoice.number} le faltan ${formatMoney(left, invoice.currency)}. Registra lo que sobra como otro ingreso.`);
  return { invoice, applied };
}

/** Enlaza un ingreso que ya estaba registrado, por ejemplo un anticipo anterior a la factura. */
export async function linkPayment(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  await atomic(req, async () => {
    const movement = idOf(input.movement);
    if (!movement) throw financeError("Escoge el ingreso.");
    const target = await lockInvoice(req, id);
    await lockRow(req, "movimientos", movement);
    const m = await req.payload.findByID({ collection: "movimientos", id: movement, depth: 0, disableErrors: true, overrideAccess: true, req });
    if (!m || m.kind !== "ingreso" || m.state === "anulado") throw financeError("Ese ingreso ya no está disponible.", 409);
    if (m.invoice) throw financeError("Ese ingreso ya está en una factura.", 409);
    if (m.splits?.length !== 1) throw financeError("Ese ingreso está repartido entre varias empresas o proyectos: no se puede enlazar.");
    if (idOf(m.splits[0].project) !== idOf(target.project)) throw financeError("Ese ingreso está en otro proyecto. Corrígelo y escoge ahí la factura.");
    const { invoice, applied } = await applyTo(req, id, { company: idOf(m.splits[0].company)!, amount: m.amount, currency: m.currency, applied: input.applied });
    await req.payload.update({ collection: "movimientos", id: m.id, data: { invoice: invoice.id, applied }, depth: 0, overrideAccess: true, req });
    await recordAudit(req, { action: "modificar", collection: "facturas", docId: invoice.id, title: invoice.number, summary: `Le aplicó el ingreso «${m.concept}», por ${formatMoney(applied, invoice.currency)}.` });
  });
}

export async function sendInvoice(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const to = recipient(input);
  const doc = await req.payload.findByID({ collection: "facturas", id: Number(id), depth: 1, disableErrors: true, overrideAccess: true, req });
  if (!doc || doc.state !== "emitida" || typeof doc.company !== "object") throw financeError("Solo se envía una factura emitida.", 409);
  const s = doc.snapshot as unknown as BillSnapshot;
  await mailPdf(req, {
    to,
    pdf: doc.pdf,
    company: doc.company,
    title: `${INVOICE_TITLE} ${doc.number}`,
    filename: `${INVOICE_TITLE} ${doc.number}.pdf`,
    summary: `Te enviamos la nota de cobro de «${s.concept}», por ${formatMoney(s.total, s.currency)}${s.dueDate ? `, con vencimiento el ${formatDay(s.dueDate)}` : ""}.`,
  });
  await keepEmail(req, doc.client, to);
  await change(req, doc.id, { lastSentTo: to, lastSentAt: new Date().toISOString() });
  await recordAudit(req, { action: "modificar", collection: "facturas", docId: doc.id, title: doc.number, summary: `La envió por correo a ${to}.` });
}

/** El PDF de un borrador, con su marca de agua. No se guarda. */
export async function previewInvoice(req: PayloadRequest, id: unknown): Promise<Buffer> {
  requireFinance(req);
  const doc = await req.payload.findByID({ collection: "facturas", id: Number(id), depth: 0, disableErrors: true, overrideAccess: true, req });
  if (!doc || doc.state !== "borrador") throw financeError("No se encontró el borrador.", 404);
  return renderInvoice(await snapshotOf(req, doc, "Sin número"), true);
}
