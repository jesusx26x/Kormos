import type { PayloadRequest } from "payload";
import type { Cliente, Empresa, Factura } from "@/payload-types";
import { recordAudit } from "../audit/record";
import { computeBill, INVOICE_TITLE, schedule, validPercent, type DiscountType, type LineInput } from "./billing";
import { dayToDb, dbToDay, financeStart, formatDay, isDay, today } from "./days";
import { mailPdf, recipient, storePdf } from "./files";
import { active, atomic, byName, financeError, idOf, isCents, lockRow, nextNumber, once, personName, reasonOf, requireFinance, textOf, type Input } from "./input";
import { formatMoney } from "./money";
import { renderInvoice, type InvoiceSnapshot, type Party } from "./pdf/render";

const MAX_LINES = 100;
const longText = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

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

async function draftData(req: PayloadRequest, input: Input) {
  const company = await active(req, "empresas", input.company, "la empresa");
  const concept = textOf(input.concept, 120);
  if (!concept) throw financeError("Escribe el concepto, por ejemplo «Cocina residencial».");
  const clientName = textOf(input.client, 120);
  if (!clientName) throw financeError("Escribe el nombre del cliente.");
  let project: number | null = null;
  if (input.project) {
    const doc = await active(req, "proyectos-clientes", input.project, "el proyecto");
    if (idOf((doc as { company?: unknown }).company) !== company.id) throw financeError("El proyecto no es de la empresa escogida.");
    project = doc.id;
  }
  const rows = Array.isArray(input.lines) ? (input.lines as Input[]) : [];
  if (rows.length > MAX_LINES) throw financeError(`Hasta ${MAX_LINES} líneas por factura.`);
  const lines = rows.map((l): LineInput => ({ description: longText(l?.description, 1000) ?? "", quantity: Number(l?.quantity), unitPrice: Number(l?.unitPrice) }));
  const discountType: DiscountType = input.discountType === "porcentaje" ? "porcentaje" : "monto";
  const discountValue = Number(input.discountValue ?? 0) || 0;
  const bill = computeBill(lines, discountType, discountValue);
  if (typeof bill === "string") throw financeError(bill);
  const depositPercent = input.depositPercent ? Number(input.depositPercent) : null;
  if (depositPercent !== null && !validPercent(depositPercent)) throw financeError("El anticipo va de 0 a 100 %, con hasta 2 decimales.");
  for (const [value, name] of [[input.date, "la fecha"], [input.dueDate, "el vencimiento"]]) if (value && !isDay(value)) throw financeError(`Revisa ${name}.`);
  return {
    concept,
    company: company.id,
    client: await byName(req, "clientes", clientName),
    clientName,
    project,
    date: isDay(input.date) ? dayToDb(input.date) : null,
    dueDate: isDay(input.dueDate) ? dayToDb(input.dueDate) : null,
    currency: input.currency === "USD" ? ("USD" as const) : ("DOP" as const),
    ...bill,
    discountType,
    discountValue,
    depositPercent,
    terms: longText(input.terms, 2000),
    notes: longText(input.notes, 2000),
  };
}

const party = (p: Empresa | Cliente): Party => ({ name: p.name, legalName: "legalName" in p ? p.legalName : null, taxId: p.taxId, phone: p.phone, email: p.email, address: p.address });
export const issuer = (c: Empresa) => ({ ...party(c), brand: c.brand ?? null, paymentInfo: c.paymentInfo ?? null });

/** Los datos del documento, tal como están hoy. Al emitir, esta copia queda fija. */
async function snapshotOf(req: PayloadRequest, f: Factura, number: string): Promise<InvoiceSnapshot> {
  const get = async <T>(collection: "empresas" | "clientes" | "proyectos-clientes", value: unknown) => {
    const id = idOf(value);
    return id ? ((await req.payload.findByID({ collection, id, depth: 0, overrideAccess: true, req })) as T) : null;
  };
  const [company, client, project] = [await get<Empresa>("empresas", f.company), await get<Cliente>("clientes", f.client), await get<{ name: string }>("proyectos-clientes", f.project)];
  return {
    number,
    company: issuer(company!),
    client: client ? party(client) : { name: f.clientName ?? "" },
    project: project?.name ?? null,
    concept: f.concept,
    date: f.date ?? dayToDb(today()),
    dueDate: f.dueDate ?? null,
    currency: f.currency,
    lines: (f.lines ?? []).map(({ description, quantity, unitPrice, amount }) => ({ description, quantity, unitPrice, amount })),
    subtotal: f.subtotal,
    discount: f.discount,
    total: f.total,
    schedule: schedule(f.total, f.depositPercent),
    terms: f.terms ?? null,
    notes: f.notes ?? null,
  };
}

export async function saveInvoice(req: PayloadRequest, id: unknown, input: Input): Promise<Factura> {
  requireFinance(req);
  if (!id) return once(req, "facturas", input, async (clientKey) => newDraft(req, input, clientKey, null));
  return atomic(req, async () => {
    const doc = await lockInvoice(req, id);
    if (doc.state !== "borrador") throw financeError("Esta factura ya se emitió: corrígela o anúlala.", 409);
    return change(req, doc.id, await draftData(req, input));
  });
}

async function newDraft(req: PayloadRequest, input: Input, clientKey: string, replaces: number | null) {
  return req.payload.create({ collection: "facturas", data: { ...(await draftData(req, input)), state: "borrador", clientKey, replaces, createdByName: personName(req) }, depth: 0, overrideAccess: true, req });
}

/** Asigna el número, congela los datos y guarda el PDF. A partir de aquí nada la altera. */
async function issueDoc(req: PayloadRequest, doc: Factura): Promise<Factura> {
  const day = doc.date ? dbToDay(doc.date) : today();
  if (day < financeStart()) throw financeError(`El registro empieza el ${formatDay(dayToDb(financeStart()))}: la fecha no puede ser anterior.`);
  if (day > today()) throw financeError("La fecha de emisión no puede ser futura.");
  if (doc.dueDate && dbToDay(doc.dueDate) < day) throw financeError("El vencimiento no puede ser antes de la fecha de emisión.");
  const company = (await active(req, "empresas", doc.company, "la empresa")) as unknown as Empresa;
  if (!company.documentPrefix) throw financeError(`Faltan las siglas para numerar de ${company.name}. Se escriben en Finanzas → Empresas.`);
  const number = await nextNumber(req, { id: company.id, prefix: company.documentPrefix }, "factura");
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
    const draft = await newDraft(req, input, clientKey, original.id);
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
  const s = doc.snapshot as unknown as InvoiceSnapshot;
  await mailPdf(req, {
    to,
    pdf: doc.pdf,
    company: doc.company,
    title: `${INVOICE_TITLE} ${doc.number}`,
    filename: `${INVOICE_TITLE} ${doc.number}.pdf`,
    summary: `Te enviamos la nota de cobro de «${s.concept}», por ${formatMoney(s.total, s.currency)}${s.dueDate ? `, con vencimiento el ${formatDay(s.dueDate)}` : ""}.`,
  });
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
