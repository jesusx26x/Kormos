import type { PayloadRequest } from "payload";
import type { Cliente, Cotizacione, Empresa, Factura } from "@/payload-types";
import { computeBill, conceptOf, lineParts, schedule, validPercent, writtenPercent, type DiscountType, type LineInput } from "./billing";
import { dayToDb, dbToDay, isDay, today } from "./days";
import { recipient } from "./files";
import { active, byName, financeError, idOf, nextNumber, projectOf, textOf, type Input } from "./input";
import type { BillSnapshot, Party } from "./pdf/render";

const MAX_LINES = 100;
export const longText = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

/** Lo que se escriba del cliente al cotizar o facturar queda en su ficha: no hay que ir a llenarla. */
async function keepContact(req: PayloadRequest, client: number, input: Input) {
  const contact = { phone: textOf(input.clientPhone, 60), email: input.clientEmail ? recipient({ to: input.clientEmail }) : null, address: longText(input.clientAddress, 300) };
  const data = Object.fromEntries(Object.entries(contact).filter(([, value]) => value));
  if (Object.keys(data).length > 0) await req.payload.update({ collection: "clientes", id: client, data, depth: 0, overrideAccess: true, req });
}

/** Lo que comparten una cotización y una factura: a quién, por qué y por cuánto. */
export async function billData(req: PayloadRequest, input: Input) {
  const company = await active(req, "empresas", input.company, "la empresa");
  const clientName = textOf(input.client, 120);
  if (!clientName) throw financeError("Escribe el nombre del cliente.");
  const rows = Array.isArray(input.lines) ? (input.lines as Input[]) : [];
  if (rows.length > MAX_LINES) throw financeError(`Hasta ${MAX_LINES} líneas por documento.`);
  const lines = rows.map((l): LineInput => ({ description: longText(l?.description, 1000) ?? "", quantity: Number(l?.quantity), unitPrice: Number(l?.unitPrice) }));
  const discountType: DiscountType = input.discountType === "porcentaje" ? "porcentaje" : "monto";
  const discountValue = Number(input.discountValue ?? 0) || 0;
  const bill = computeBill(lines, discountType, discountValue);
  if (typeof bill === "string") throw financeError(bill);
  // Sin concepto, vale lo que se ofrece: es lo que ya se ve en la pantalla
  const concept = textOf(input.concept, 120) ?? conceptOf(bill.lines.map((l) => lineParts(l.description).name));
  const depositPercent = input.depositPercent ? Number(input.depositPercent) : null;
  if (depositPercent !== null && !validPercent(depositPercent)) throw financeError("El anticipo va de 0 a 100 %, con hasta 2 decimales.");
  for (const [value, name] of [[input.date, "la fecha"], [input.dueDate, "el vencimiento"]]) if (value && !isDay(value)) throw financeError(`Revisa ${name}.`);
  const client = (await byName(req, "clientes", clientName))!;
  await keepContact(req, client, input);
  return {
    concept,
    company: company.id,
    client,
    clientName,
    project: await projectOf(req, input, company.id, client),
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
export const issuer = (c: Empresa) => ({ ...party(c), brand: c.brand ?? null, instagram: c.instagram ?? null, paymentInfo: c.paymentInfo ?? null });

/** Comprueba las fechas y toma el número. Va dentro de la operación que emite. */
export async function numberFor(req: PayloadRequest, doc: { company: unknown; date?: string | null; dueDate?: string | null }, type: "cotizacion" | "factura") {
  const day = doc.date ? dbToDay(doc.date) : today();
  if (day > today()) throw financeError("La fecha de emisión no puede ser futura.");
  if (doc.dueDate && dbToDay(doc.dueDate) < day) throw financeError("El vencimiento no puede ser antes de la fecha de emisión.");
  const company = (await active(req, "empresas", doc.company, "la empresa")) as unknown as Empresa;
  if (!company.documentPrefix) throw financeError(`Faltan las siglas para numerar de ${company.name}. Se escriben en Finanzas → Configurar → Datos de las empresas.`);
  return { day, number: await nextNumber(req, { id: company.id, prefix: company.documentPrefix }, type) };
}

/** Los datos del documento, tal como están hoy. Al emitir, esta copia queda fija. */
export async function snapshotOf(req: PayloadRequest, f: Factura | Cotizacione, number: string): Promise<BillSnapshot> {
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
    discountPercent: writtenPercent(f.discountType, f.discountValue),
    total: f.total,
    schedule: schedule(f.total, f.depositPercent),
    terms: f.terms ?? null,
    notes: f.notes ?? null,
    depositPercent: f.depositPercent ?? null,
    deliveryTime: "deliveryTime" in f ? (f.deliveryTime ?? null) : null,
    quote: "quote" in f && f.quote ? ((await req.payload.findByID({ collection: "cotizaciones", id: idOf(f.quote)!, depth: 0, overrideAccess: true, req })).number ?? null) : null,
  };
}
