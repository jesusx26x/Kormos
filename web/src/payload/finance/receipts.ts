import type { PayloadRequest } from "payload";
import type { Empresa, Movimiento } from "@/payload-types";
import { recordAudit } from "../audit/record";
import { METHOD_LABELS } from "./billing";
import { keepEmail, mailPdf, recipient, storePdf } from "./files";
import { atomic, financeError, idOf, lockRow, nextNumber, requireFinance, type Input } from "./input";
import { issuer } from "./bills";
import { paymentsOf } from "./invoices";
import { formatMoney } from "./money";
import { renderReceipt, type ReceiptSnapshot } from "./pdf/render";

const populated = <T>(value: unknown) => (value && typeof value === "object" ? (value as T) : null);
/** El recibo sale a nombre de la empresa que hizo el trabajo, aunque el dinero entrara a otra. */
const companyOf = (m: Movimiento) => populated<Empresa>(m.splits?.length === 1 ? m.splits[0].company : m.company)!;

async function load(req: PayloadRequest, id: number): Promise<Movimiento> {
  const m = await req.payload.findByID({ collection: "movimientos", id, depth: 1, disableErrors: true, overrideAccess: true, req });
  if (!m) throw financeError("No se encontró el movimiento.", 404);
  if (m.kind !== "ingreso") throw financeError("Solo los ingresos llevan recibo de pago.");
  if (m.state === "anulado") throw financeError("Este ingreso está anulado.", 409);
  return m;
}

/** Numera y guarda el recibo de un ingreso, una sola vez. Pedirlo de nuevo devuelve el mismo. */
export async function issueReceipt(req: PayloadRequest, value: unknown): Promise<Movimiento> {
  requireFinance(req);
  const id = idOf(Number(value));
  if (!id) throw financeError("No se encontró el movimiento.", 404);
  return atomic(req, async () => {
    await lockRow(req, "movimientos", id);
    const m = await load(req, id);
    if (m.receiptNumber) return m;
    const company = companyOf(m);
    if (!company.documentPrefix) throw financeError(`Faltan las siglas para numerar de ${company.name}. Se escriben en Finanzas → Configurar → Datos de las empresas.`);

    let invoice: ReceiptSnapshot["invoice"] = null;
    const billed = populated<{ id: number; number: string; currency: "DOP" | "USD"; total: number }>(m.invoice);
    if (billed) {
      // Hasta este cobro, no más: un recibo hecho tarde no debe contar los pagos que vinieron después
      const payments = await paymentsOf(req, billed.id);
      const upTo = payments.slice(0, payments.findIndex((p) => p.id === m.id) + 1);
      invoice = { number: billed.number, currency: billed.currency, total: billed.total, applied: m.applied ?? 0, paid: upTo.reduce((a, p) => a + (p.applied ?? 0), 0) };
    }
    const client = populated<{ name: string }>(m.client);
    const number = await nextNumber(req, { id: company.id, prefix: company.documentPrefix }, "recibo");
    const pdf = await storePdf(
      req,
      `Recibo de pago ${number}.pdf`,
      await renderReceipt({
        number,
        company: issuer(company),
        client,
        project: m.splits?.length === 1 ? (populated<{ name: string }>(m.splits[0].project)?.name ?? null) : null,
        concept: m.concept,
        date: m.date,
        currency: m.currency,
        amount: m.amount,
        method: m.method ? METHOD_LABELS[m.method] : null,
        reference: m.reference ?? null,
        invoice,
      }),
    );
    await req.payload.update({ collection: "movimientos", id, data: { receiptNumber: number, receiptPdf: pdf }, depth: 0, overrideAccess: true, req });
    await recordAudit(req, { action: "modificar", collection: "movimientos", docId: id, title: m.concept, summary: `Emitió el recibo ${number}, por ${formatMoney(m.amount, m.currency)}.` });
    return load(req, id);
  });
}

export async function sendReceipt(req: PayloadRequest, id: unknown, input: Input) {
  requireFinance(req);
  const to = recipient(input);
  const m = await issueReceipt(req, id);
  await mailPdf(req, {
    to,
    pdf: m.receiptPdf,
    company: companyOf(m),
    title: `Recibo de pago ${m.receiptNumber}`,
    filename: `Recibo de pago ${m.receiptNumber}.pdf`,
    summary: `Recibimos tu pago de ${formatMoney(m.amount, m.currency)} por «${m.concept}». Gracias.`,
  });
  await keepEmail(req, m.client, to);
  await recordAudit(req, { action: "modificar", collection: "movimientos", docId: m.id, title: m.concept, summary: `Envió el recibo ${m.receiptNumber} a ${to}.` });
}
