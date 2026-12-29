import type { PayloadRequest } from "payload";
import type { CuentasPorPagar } from "@/payload-types";
import { recordAudit } from "../audit/record";
import { documentsOf, joinDocuments, warnRepeated } from "./attachments";
import { dayToDb, financeStart, formatDay, isDay, today } from "./days";
import { active, atomic, byName, financeError, idOf, isCents, lockRow, once, personName, reasonOf, requireFinance, textOf, type Input } from "./input";
import { BASE, CURRENCIES, formatMoney, validRate, type Currency } from "./money";

// Lo que se debe a un proveedor (o a quien pagó algo de su bolsillo). No mueve
// dinero: la caja y los reportes cambian al pagarla, con un gasto enlazado. Lo
// pagado se suma siempre de esos gastos, igual que en las facturas.

const all = { depth: 0, overrideAccess: true } as const;
const change = (req: PayloadRequest, id: number, data: Partial<CuentasPorPagar>) => req.payload.update({ collection: "cuentas-por-pagar", id, data, ...all, req });
const describe = (p: Pick<CuentasPorPagar, "total" | "currency" | "dueDate">) => `${formatMoney(p.total, p.currency)}${p.dueDate ? `, vence el ${formatDay(p.dueDate)}` : ""}`;

async function lockPayable(req: PayloadRequest, value: unknown): Promise<CuentasPorPagar> {
  const id = idOf(Number(value));
  if (!id) throw financeError("No se encontró la cuenta por pagar.", 404);
  await lockRow(req, "cuentas_por_pagar", id);
  const doc = await req.payload.findByID({ collection: "cuentas-por-pagar", id, disableErrors: true, ...all, req });
  if (!doc) throw financeError("No se encontró la cuenta por pagar.", 404);
  return doc;
}

const paidOf = async (req: PayloadRequest, payable: number) =>
  (await req.payload.find({ collection: "movimientos", where: { payable: { equals: payable }, state: { not_equals: "anulado" } }, pagination: false, ...all, req })).docs.reduce((sum, m) => sum + (m.applied ?? 0), 0);

async function prepare(req: PayloadRequest, input: Input) {
  const concept = textOf(input.concept, 200);
  if (!concept) throw financeError("Escribe qué se compró o contrató.");
  if (!isCents(input.total)) throw financeError("Escribe un monto mayor que cero.");
  if (!isDay(input.date)) throw financeError("Escoge la fecha de la compra.");
  if (input.date < financeStart()) throw financeError(`El registro empieza el ${formatDay(dayToDb(financeStart()))}: la fecha no puede ser anterior.`);
  if (input.date > today()) throw financeError("La fecha de la compra no puede ser futura.");
  if (input.dueDate && (!isDay(input.dueDate) || input.dueDate < input.date)) throw financeError("El vencimiento no puede ser antes de la compra.");
  const currency = input.currency as Currency;
  if (!Object.hasOwn(CURRENCIES, String(currency))) throw financeError("Escoge la moneda.");
  if (currency !== BASE && !validRate(input.rate)) throw financeError("Escribe la tasa del día, en pesos por dólar.");

  const company = await active(req, "empresas", input.company, "la empresa");
  const category = await active(req, "categorias-finanzas", input.category, "la categoría");
  if ((category as { type?: string }).type !== "gasto") throw financeError("Esa categoría no es de gastos.");
  let project: number | null = null;
  if (input.project) {
    const doc = await active(req, "proyectos-clientes", input.project, "el proyecto");
    if (idOf((doc as { company?: unknown }).company) !== company.id) throw financeError("El proyecto no es de la empresa escogida.");
    project = doc.id;
  }
  const supplier = await byName(req, "proveedores", input.supplier);
  if (!supplier) throw financeError("Escribe a quién se le debe.");
  return {
    concept,
    total: input.total,
    date: dayToDb(input.date),
    dueDate: input.dueDate ? dayToDb(input.dueDate as string) : null,
    currency,
    rate: currency === BASE ? 1 : (input.rate as number),
    company: company.id,
    category: category.id,
    project,
    supplier,
    supplierDocument: textOf(input.supplierDocument, 60),
    notes: typeof input.notes === "string" && input.notes.trim() ? input.notes.trim().slice(0, 2000) : null,
  };
}

/** La misma factura del mismo proveedor, escrita dos veces. */
async function warnSameNumber(req: PayloadRequest, { supplier, supplierDocument }: { supplier: number; supplierDocument: string | null }, except: number | null) {
  if (!supplierDocument) return;
  const { docs } = await req.payload.find({
    collection: "cuentas-por-pagar",
    where: { and: [{ supplier: { equals: supplier } }, { supplierDocument: { equals: supplierDocument } }, { state: { equals: "vigente" } }, ...(except ? [{ id: { not_equals: except } }] : [])] },
    limit: 1,
    ...all,
    req,
  });
  if (docs[0]) throw financeError(`Ya hay una cuenta de ese proveedor con el número ${supplierDocument}: «${docs[0].concept}», por ${formatMoney(docs[0].total, docs[0].currency)}.`, 409, { code: "recibo-repetido" });
}

export async function createPayable(req: PayloadRequest, input: Input) {
  requireFinance(req);
  return once(req, "cuentas-por-pagar", input, async (clientKey) => {
    const data = await prepare(req, input);
    const documents = await documentsOf(req, input.documents);
    if (input.allowRepeated !== true) {
      await warnRepeated(req, documents, {});
      await warnSameNumber(req, data, null);
    }
    const doc = await req.payload.create({ collection: "cuentas-por-pagar", data: { ...data, documents, hasDocument: documents.length > 0, state: "vigente", clientKey, registeredByName: personName(req) }, ...all, req });
    await recordAudit(req, { action: "crear", collection: "cuentas-por-pagar", docId: doc.id, title: doc.concept, summary: `Cuenta por pagar de ${describe(doc)}.` });
    return doc;
  });
}

/** Todavía no es dinero movido: se cambia en la misma ficha, y la bitácora guarda qué decía antes y por qué. */
export async function updatePayable(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  return atomic(req, async () => {
    const before = await lockPayable(req, id);
    if (before.state === "anulada") throw financeError("Esta cuenta está anulada.", 409);
    const data = await prepare(req, input);
    const paid = await paidOf(req, before.id);
    if (paid > 0) {
      // Los pagos ya están en el libro con estos datos
      const fixed = [
        ["company", "la empresa"],
        ["supplier", "el proveedor"],
        ["project", "el proyecto"],
        ["category", "la categoría"],
        ["currency", "la moneda"],
      ] as const;
      const plain = (value: unknown) => idOf(value) ?? value ?? null;
      const changed = fixed.find(([field]) => plain(before[field]) !== plain(data[field]));
      if (changed) throw financeError(`No se puede cambiar ${changed[1]}: ya tiene pagos. Anula primero los pagos.`, 409);
      if (data.total < paid) throw financeError(`Ya se pagaron ${formatMoney(paid, before.currency)}: el total no puede ser menor.`);
    }
    if (input.allowRepeated !== true) await warnSameNumber(req, data, before.id);
    const doc = await change(req, before.id, data);
    await recordAudit(req, {
      action: "modificar",
      collection: "cuentas-por-pagar",
      docId: doc.id,
      title: doc.concept,
      summary: `Antes: «${before.concept}», ${describe(before)}. Ahora: «${doc.concept}», ${describe(doc)}. Motivo: ${reason}`,
    });
    return doc;
  });
}

export async function voidPayable(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  await atomic(req, async () => {
    const doc = await lockPayable(req, id);
    if (doc.state === "anulada") throw financeError("Esta cuenta ya estaba anulada.", 409);
    if ((await paidOf(req, doc.id)) > 0) throw financeError("Esta cuenta tiene pagos. Anula primero los pagos.", 409);
    await change(req, doc.id, { state: "anulada", voidedByName: personName(req), voidedAt: new Date().toISOString(), voidReason: reason });
    await recordAudit(req, { action: "anular", collection: "cuentas-por-pagar", docId: doc.id, title: doc.concept, summary: `${describe(doc)}. Motivo: ${reason}` });
  });
}

export async function attachToPayable(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const added = await documentsOf(req, input.documents);
  if (added.length === 0) throw financeError("Escoge al menos un archivo.");
  await atomic(req, async () => {
    const doc = await lockPayable(req, id);
    if (doc.state === "anulada") throw financeError("Esta cuenta está anulada.", 409);
    if (input.allowRepeated !== true) await warnRepeated(req, added, { payable: doc.id });
    await change(req, doc.id, { documents: joinDocuments(doc.documents, added), hasDocument: true });
    // Sus pagos dejan de contar como gastos sin recibo
    await req.payload.update({ collection: "movimientos", where: { payable: { equals: doc.id }, hasDocument: { equals: false } }, data: { hasDocument: true }, ...all, req });
    await recordAudit(req, { action: "modificar", collection: "cuentas-por-pagar", docId: doc.id, title: doc.concept, summary: added.length === 1 ? "Agregó un archivo." : `Agregó ${added.length} archivos.` });
  });
}

/** Comprueba un pago contra lo que falta, con la cuenta apartada: dos pagos a la vez no la pasan. */
export async function applyToPayable(req: PayloadRequest, value: unknown, payment: { company: number; amount: number; currency: Currency; applied: unknown }) {
  requireFinance(req);
  const payable = await lockPayable(req, value);
  if (payable.state !== "vigente") throw financeError("Esa cuenta por pagar está anulada.", 409);
  if (idOf(payable.company) !== payment.company) throw financeError("La cuenta por pagar es de otra empresa.");
  const applied = payable.currency === payment.currency ? payment.amount : payment.applied;
  if (!isCents(applied)) throw financeError(`La cuenta está en otra moneda: escribe cuánto abona en ${payable.currency === "USD" ? "dólares" : "pesos"}.`);
  const left = payable.total - (await paidOf(req, payable.id));
  if (left <= 0) throw financeError("Esa cuenta ya está pagada.", 409);
  if (applied > left) throw financeError(`A esa cuenta le faltan ${formatMoney(left, payable.currency)}. Registra lo que sobra como otro gasto.`);
  return { payable, applied };
}
