import { sql } from "@payloadcms/db-postgres/drizzle";
import { APIError, commitTransaction, initTransaction, killTransaction, type CollectionSlug, type PayloadRequest } from "payload";
import type { Movimiento } from "@/payload-types";
import { recordAudit } from "../audit/record";
import { canManageFinance, canRecordExpenses, isDirection } from "../roles";
import { dayToDb, dbToDay, financeStart, formatDay, isDay, today } from "./days";
import { assertBalanced, isKind, KINDS, linesFor, reverse, type Kind, type Line, type Operation, type Split } from "./ledger";
import { BASE, formatAmount, formatMoney, MAX_CENTS, validRate, type Currency } from "./money";

/** Lo que manda la pantalla de registro. Llega de fuera: cada dato se comprueba aquí. */
type Input = Record<string, unknown>;

const METHODS = ["transferencia", "efectivo", "tarjeta", "cheque", "otra"] as const;
const MAX_DOCUMENTS = 10;

export const financeError = (message: string, status = 400, data: Record<string, unknown> | null = null) => new APIError(message, status, data, true);

const idOf = (value: unknown): number | null => {
  const id = value && typeof value === "object" && "id" in value ? value.id : value;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
};
const textOf = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().replace(/\s+/g, " ").slice(0, max) : null);
const isCents = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= MAX_CENTS;

const personName = (req: PayloadRequest) => req.user?.name?.trim() || req.user?.email || "Sistema";

/** Una ficha que existe y está en uso. `label` dice qué falta con las palabras de la pantalla. */
async function active(req: PayloadRequest, collection: CollectionSlug, value: unknown, label: string) {
  const id = idOf(value);
  if (!id) throw financeError(`Escoge ${label}.`);
  const doc = (await req.payload.findByID({ collection, id, depth: 0, disableErrors: true, overrideAccess: true, req })) as unknown as Record<string, unknown> | null;
  if (!doc || doc.active === false) throw financeError(`${label[0].toUpperCase()}${label.slice(1)} ya no está disponible. Escoge otra vez.`);
  return { ...doc, id };
}

const account = async (req: PayloadRequest, value: unknown, label: string) => {
  const doc = await active(req, "cuentas", value, label);
  return { id: doc.id, currency: (doc as { currency?: Currency }).currency ?? BASE };
};

/** Busca por nombre sin distinguir mayúsculas; si no existe, crea la ficha. */
async function byName(req: PayloadRequest, collection: "clientes" | "proveedores", value: unknown): Promise<number | null> {
  const name = textOf(value, 120);
  if (!name) return null;
  const same = (other: string) => other.trim().toLocaleLowerCase("es") === name.toLocaleLowerCase("es");
  const { docs } = await req.payload.find({ collection, where: { name: { like: name } }, limit: 50, depth: 0, overrideAccess: true, req });
  const found = docs.find((d) => same(d.name));
  return found ? found.id : (await req.payload.create({ collection, data: { name, active: true }, depth: 0, overrideAccess: true, req })).id;
}

async function splitsOf(req: PayloadRequest, value: unknown, total: number, kind: Kind): Promise<Split[]> {
  if (!Array.isArray(value) || value.length === 0 || value.length > 30) throw financeError("Escoge a qué empresa corresponde.");
  const splits: Split[] = [];
  for (const row of value as Input[]) {
    if (!isCents(row?.amount)) throw financeError("Cada parte del reparto necesita un monto mayor que cero.");
    const company = await active(req, "empresas", row.company, "la empresa");
    let project: number | null = null;
    if (row.project) {
      const doc = await active(req, "proyectos-clientes", row.project, "el proyecto");
      if (idOf((doc as { company?: unknown }).company) !== company.id) throw financeError("El proyecto no es de la empresa escogida.");
      project = doc.id;
    }
    if (splits.some((s) => s.company === company.id && s.project === project)) throw financeError("Hay dos partes iguales en el reparto: júntalas en una.");
    splits.push({ company: company.id, project, amount: row.amount });
  }
  const sum = splits.reduce((a, s) => a + s.amount, 0);
  if (sum !== total) throw financeError(`El reparto suma ${formatAmount(sum)} y el ${kind} es de ${formatAmount(total)}.`);
  return splits;
}

async function documentsOf(req: PayloadRequest, value: unknown): Promise<number[]> {
  const ids = [...new Set((Array.isArray(value) ? value : []).map(idOf))];
  if (ids.length > MAX_DOCUMENTS) throw financeError(`Hasta ${MAX_DOCUMENTS} archivos por movimiento.`);
  for (const id of ids) {
    // Con sus propios permisos: el personal solo puede usar los recibos que subió
    const doc = id && (await req.payload.findByID({ collection: "documentos", id, depth: 0, disableErrors: true, overrideAccess: false, user: req.user, req }));
    if (!doc) throw financeError("No se encontró uno de los archivos. Vuelve a subirlo.");
  }
  return ids as number[];
}

/** El mismo archivo ya está en otro movimiento vigente: casi siempre es un gasto registrado dos veces. */
async function warnRepeated(req: PayloadRequest, documents: number[], except: number | null) {
  if (documents.length === 0) return;
  const { docs } = await req.payload.find({ collection: "documentos", where: { id: { in: documents } }, limit: MAX_DOCUMENTS, depth: 0, overrideAccess: true, req });
  const prints = docs.map((d) => d.sha256).filter(Boolean);
  if (prints.length === 0) return;
  const same = await req.payload.find({ collection: "documentos", where: { sha256: { in: prints } }, limit: 200, depth: 0, overrideAccess: true, req });
  const used = await req.payload.find({
    collection: "movimientos",
    where: { and: [{ documents: { in: same.docs.map((d) => d.id) } }, { state: { not_equals: "anulado" } }, ...(except ? [{ id: { not_equals: except } }] : [])] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  });
  const other = used.docs[0];
  // El personal solo ve lo suyo: no se le cuenta qué registró otra persona
  const detail = other && canManageFinance(req.user) ? ` en «${other.concept}», del ${formatDay(other.date)}, por ${formatMoney(other.amount, other.currency)}` : "";
  if (other) throw financeError(`Este recibo ya está registrado${detail}.`, 409, { code: "recibo-repetido" });
}

type Prepared = { operation: Operation; data: Omit<Movimiento, "id" | "createdAt" | "updatedAt" | "clientKey" | "state" | "registeredByName"> };

async function prepare(req: PayloadRequest, input: Input): Promise<Prepared> {
  const { kind, date, amount } = input;
  if (!isKind(kind)) throw financeError("Falta decir qué se registra.");
  if (!canManageFinance(req.user) && kind !== "gasto") throw financeError("Tu usuario solo puede registrar gastos.", 403);
  if (!isCents(amount)) throw financeError("Escribe un monto mayor que cero.");
  if (!isDay(date)) throw financeError("Escoge la fecha.");
  if (date < financeStart()) throw financeError(`El registro empieza el ${formatDay(dayToDb(financeStart()))}: la fecha no puede ser anterior.`);
  if (date > today()) throw financeError("La fecha no puede ser futura: aquí se registra dinero que ya se movió.");
  const concept = textOf(input.concept, 200) ?? (kind === "gasto" || kind === "ingreso" ? null : KINDS[kind].label);
  if (!concept) throw financeError("Escribe para qué fue.");

  const twoSided = kind === "transferencia" || kind === "entre-empresas";
  const from = await account(req, input.account, twoSided ? "la cuenta de donde sale" : "la cuenta");
  const company = await active(req, "empresas", input.company, "la empresa");
  const operation: Operation = { kind, amount, currency: from.currency, rate: 1, account: from.id, company: company.id, category: null, splits: [] };

  if (twoSided) {
    const to = await account(req, input.toAccount, "la cuenta que recibe");
    operation.toAccount = to.id;
    operation.toCurrency = to.currency;
    if (kind === "entre-empresas") {
      operation.toCompany = (await active(req, "empresas", input.toCompany, "la empresa que recibe")).id;
      if (operation.toCompany === company.id) throw financeError("Escoge dos empresas distintas.");
    } else if (to.id === from.id) throw financeError("Escoge dos cuentas distintas.");
    if (to.currency === from.currency) operation.toAmount = amount;
    else if (isCents(input.toAmount)) operation.toAmount = input.toAmount;
    else throw financeError("Las cuentas tienen monedas distintas: escribe cuánto llegó a la otra.");
  }

  const rateNeeded = from.currency !== BASE && !(twoSided && operation.toCurrency === BASE);
  if (rateNeeded) {
    if (!validRate(input.rate)) throw financeError("Escribe la tasa del día, en pesos por dólar.");
    operation.rate = input.rate;
  }

  if (kind === "gasto" || kind === "ingreso") {
    const category = await active(req, "categorias-finanzas", input.category, "la categoría");
    if ((category as { type?: string }).type !== kind) throw financeError(`Esa categoría no es de ${kind}s.`);
    operation.category = category.id;
    operation.splits = await splitsOf(req, input.splits, amount, kind);
  }

  let partner: { id: number; name: string } | null = null;
  if (kind === "aporte" || kind === "retiro") {
    const id = idOf(input.partner);
    const user = id ? await req.payload.findByID({ collection: "usuarios", id, depth: 0, disableErrors: true, overrideAccess: true, req }) : null;
    if (!user || !isDirection(user)) throw financeError("Escoge qué propietario.");
    partner = { id: user.id, name: user.name?.trim() || user.email };
  }

  const documents = await documentsOf(req, input.documents);
  const tax = input.tax == null ? null : isCents(input.tax) && input.tax < amount ? input.tax : undefined;
  if (tax === undefined) throw financeError("El ITBIS debe ser menor que el monto.");
  const method = METHODS.find((m) => m === input.method) ?? null;

  return {
    operation,
    data: {
      concept,
      date: dayToDb(date),
      kind,
      amount,
      currency: operation.currency,
      rate: operation.rate,
      company: operation.company,
      account: operation.account,
      toCompany: operation.toCompany ?? null,
      toAccount: operation.toAccount ?? null,
      toAmount: operation.toAmount ?? null,
      splits: operation.splits,
      category: operation.category,
      supplier: kind === "gasto" ? await byName(req, "proveedores", input.supplier) : null,
      client: kind === "ingreso" ? await byName(req, "clientes", input.client) : null,
      partner: partner?.id ?? null,
      partnerName: partner?.name ?? null,
      method,
      reference: textOf(input.reference, 100),
      supplierDocument: kind === "gasto" ? textOf(input.supplierDocument, 60) : null,
      tax: kind === "gasto" ? tax : null,
      notes: typeof input.notes === "string" && input.notes.trim() ? input.notes.trim().slice(0, 2000) : null,
      documents,
      hasDocument: documents.length > 0,
    },
  };
}

async function writeLines(req: PayloadRequest, movement: { id: number; kind: Kind; date: string }, lines: Line[], reversal: boolean) {
  assertBalanced(lines);
  for (const [i, line] of lines.entries()) {
    await req.payload.create({
      collection: "libro",
      data: { ...line, key: `${movement.id}:${i}${reversal ? ":R" : ""}`, movement: movement.id, kind: movement.kind, date: movement.date, reversal },
      depth: 0,
      overrideAccess: true,
      req,
    });
  }
}

/** Las líneas tal como se escribieron: la anulación las invierte, no las vuelve a calcular. */
async function writtenLines(req: PayloadRequest, movement: number): Promise<Line[]> {
  const { docs } = await req.payload.find({ collection: "libro", where: { movement: { equals: movement }, reversal: { equals: false } }, sort: "id", pagination: false, depth: 0, overrideAccess: true, req });
  return docs.map((d) => ({
    book: d.book,
    company: idOf(d.company)!,
    counterparty: idOf(d.counterparty),
    account: idOf(d.account),
    project: idOf(d.project),
    category: idOf(d.category),
    amount: d.amount,
    native: d.native ?? null,
    currency: (d.currency as Currency) ?? null,
  }));
}

/** Todo o nada: si algo falla a mitad, no queda ni el movimiento, ni el libro, ni el apunte. */
async function atomic<T>(req: PayloadRequest, work: () => Promise<T>): Promise<T> {
  const mine = await initTransaction(req);
  try {
    const result = await work();
    if (mine) await commitTransaction(req);
    return result;
  } catch (error) {
    if (mine) await killTransaction(req);
    throw error;
  }
}

/** Dos personas sobre el mismo movimiento: la segunda espera y ve lo que hizo la primera. */
async function lockMovement(req: PayloadRequest, value: unknown): Promise<Movimiento> {
  const id = idOf(Number(value));
  if (!id) throw financeError("No se encontró el movimiento.", 404);
  const db = req.payload.db as unknown as { name: string; sessions: Record<string | number, { db: { execute: (q: unknown) => Promise<unknown> } }> };
  const transaction = await req.transactionID;
  if (db.name === "postgres" && transaction) await db.sessions[transaction].db.execute(sql`SELECT id FROM movimientos WHERE id = ${id} FOR UPDATE`);
  const doc = await req.payload.findByID({ collection: "movimientos", id, depth: 0, disableErrors: true, overrideAccess: true, req });
  if (!doc) throw financeError("No se encontró el movimiento.", 404);
  return doc;
}

const change = (req: PayloadRequest, id: number, data: Partial<Movimiento>) => req.payload.update({ collection: "movimientos", id, data, depth: 0, overrideAccess: true, req });

const describe = (m: Pick<Movimiento, "kind" | "amount" | "currency" | "date">) => `${KINDS[m.kind].label} de ${formatMoney(m.amount, m.currency)}, del ${formatDay(m.date)}`;

async function create(req: PayloadRequest, input: Input, clientKey: string, replaces: number | null, accepted: (number | null)[] = []) {
  const { operation, data } = await prepare(req, input);
  // Al corregir, los recibos que ya traía el original se aceptaron en su momento
  const fresh = (data.documents as number[]).filter((d) => !accepted.includes(d));
  if (input.allowRepeated !== true) await warnRepeated(req, fresh, replaces);
  const isExpense = data.kind === "gasto";
  const approved = isExpense && input.approve === true;
  if (approved && !(isDirection(req.user) && canManageFinance(req.user))) throw financeError("Solo un propietario puede aprobar.", 403);
  const now = new Date().toISOString();
  const doc = await req.payload.create({
    collection: "movimientos",
    data: {
      ...data,
      clientKey,
      replaces,
      state: !isExpense ? "confirmado" : approved ? "aprobado" : "por-aprobar",
      registeredBy: req.user!.id,
      registeredByName: personName(req),
      ...(approved ? { approvedByName: personName(req), approvedAt: now } : {}),
    },
    depth: 0,
    overrideAccess: true,
    req,
  });
  await writeLines(req, doc, linesFor(operation), false);
  await recordAudit(req, { action: "crear", collection: "movimientos", docId: doc.id, title: doc.concept, summary: `${describe(doc)}.${replaces ? ` Corrige el movimiento ${replaces}.` : ""}${approved ? " Aprobado al registrar." : ""}` });
  return doc;
}

async function voidIt(req: PayloadRequest, doc: Movimiento, reason: string) {
  if (doc.state === "anulado") throw financeError("Este movimiento ya estaba anulado.", 409);
  await writeLines(req, doc, reverse(await writtenLines(req, doc.id)), true);
  await change(req, doc.id, { state: "anulado", voidedByName: personName(req), voidedAt: new Date().toISOString(), voidReason: reason });
  await recordAudit(req, { action: "anular", collection: "movimientos", docId: doc.id, title: doc.concept, summary: `${describe(doc)}. Motivo: ${reason}` });
}

const requireFinance = (req: PayloadRequest) => {
  if (!req.user) throw financeError("Inicia sesión en el panel.", 401);
  if (!canManageFinance(req.user)) throw financeError("No tienes permiso para esto.", 403);
};
const reasonOf = (input: Input) => {
  const reason = textOf(input.reason, 300);
  if (!reason || reason.length < 4) throw financeError("Escribe el motivo: queda en el historial.");
  return reason;
};

/** Registra una vez aunque la petición llegue dos (doble toque, o reintento tras quedarse sin señal). */
async function once(req: PayloadRequest, input: Input, work: (key: string) => Promise<Movimiento>): Promise<Movimiento> {
  if (typeof input.clientKey !== "string" || !/^[\w-]{16,64}$/.test(input.clientKey)) throw financeError("Recarga la página e inténtalo de nuevo.");
  const key = `${req.user!.id}:${input.clientKey}`;
  const existing = async () => (await req.payload.find({ collection: "movimientos", where: { clientKey: { equals: key } }, limit: 1, depth: 0, overrideAccess: true })).docs[0];
  const before = await existing();
  if (before) return before;
  try {
    return await atomic(req, () => work(key));
  } catch (error) {
    const saved = await existing();
    if (saved) return saved;
    throw error;
  }
}

export async function registerMovement(req: PayloadRequest, input: Input) {
  if (!req.user) throw financeError("Inicia sesión en el panel.", 401);
  if (!canRecordExpenses(req.user)) throw financeError("No tienes permiso para esto.", 403);
  return once(req, input, (key) => create(req, input, key, null));
}

/** Corregir es anular el original y registrar otro en su lugar, enlazados. */
export async function correctMovement(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  return once(req, input, async (key) => {
    const original = await lockMovement(req, id);
    if (input.kind !== original.kind) throw financeError("Para cambiar el tipo, anula este movimiento y registra uno nuevo.");
    await voidIt(req, original, reason);
    const doc = await create(req, input, key, original.id, (original.documents ?? []).map(idOf));
    await change(req, original.id, { replacedBy: doc.id });
    return doc;
  });
}

export async function voidMovement(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const reason = reasonOf(input);
  await atomic(req, async () => voidIt(req, await lockMovement(req, id), reason));
}

export async function approveMovement(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  if (!isDirection(req.user)) throw financeError("Solo un propietario puede aprobar.", 403);
  await atomic(req, async () => {
    const doc = await lockMovement(req, id);
    if (doc.state !== "por-aprobar") throw financeError(doc.state === "aprobado" ? `Ya lo aprobó ${doc.approvedByName}.` : "Este movimiento no espera aprobación.", 409);
    const note = textOf(input.note, 300);
    await change(req, doc.id, { state: "aprobado", approvedByName: personName(req), approvedAt: new Date().toISOString(), approvalNote: note });
    await recordAudit(req, { action: "aprobar", collection: "movimientos", docId: doc.id, title: doc.concept, summary: `${describe(doc)}. Lo registró ${doc.registeredByName}.${note ? ` Motivo: ${note}` : ""}` });
  });
}

/** Agrega recibos a un movimiento ya registrado. Los que tenía no se quitan. */
export async function attachDocuments(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const added = await documentsOf(req, input.documents);
  if (added.length === 0) throw financeError("Escoge al menos un archivo.");
  await atomic(req, async () => {
    const doc = await lockMovement(req, id);
    if (doc.state === "anulado") throw financeError("Este movimiento está anulado.", 409);
    if (input.allowRepeated !== true) await warnRepeated(req, added, doc.id);
    const documents = [...new Set([...(doc.documents ?? []).map(idOf), ...added])] as number[];
    if (documents.length > MAX_DOCUMENTS) throw financeError(`Hasta ${MAX_DOCUMENTS} archivos por movimiento.`);
    await change(req, doc.id, { documents, hasDocument: true });
    await recordAudit(req, { action: "modificar", collection: "movimientos", docId: doc.id, title: doc.concept, summary: added.length === 1 ? "Agregó un recibo." : `Agregó ${added.length} recibos.` });
  });
}

/** Lo ya registrado, en el formato de la pantalla, para corregirlo sin volver a escribir todo. */
export const toInput = (m: Movimiento) => ({
  kind: m.kind,
  date: dbToDay(m.date),
  amount: m.amount,
  rate: m.rate,
  concept: m.concept,
  account: idOf(m.account),
  company: idOf(m.company),
  toAccount: idOf(m.toAccount),
  toCompany: idOf(m.toCompany),
  toAmount: m.toAmount ?? null,
  category: idOf(m.category),
  splits: (m.splits ?? []).map((s) => ({ company: idOf(s.company)!, project: idOf(s.project), amount: s.amount })),
  partner: idOf(m.partner),
  method: m.method ?? null,
  reference: m.reference ?? "",
  supplierDocument: m.supplierDocument ?? "",
  tax: m.tax ?? null,
  notes: m.notes ?? "",
  documents: (m.documents ?? []).map(idOf).filter((d): d is number => d !== null),
});
