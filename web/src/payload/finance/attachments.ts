import type { PayloadRequest } from "payload";
import { canManageFinance } from "../roles";
import { formatDay } from "./days";
import { financeError, idOf } from "./input";
import { formatMoney } from "./money";

const MAX_DOCUMENTS = 10;
const tooMany = () => financeError(`Hasta ${MAX_DOCUMENTS} archivos.`);

/** Los recibos y facturas de proveedor que manda una pantalla: ya subidos, y al alcance de quien los usa. */
export async function documentsOf(req: PayloadRequest, value: unknown): Promise<number[]> {
  const ids = [...new Set((Array.isArray(value) ? value : []).map(idOf))];
  if (ids.length > MAX_DOCUMENTS) throw tooMany();
  for (const id of ids) {
    // Con sus propios permisos: el personal solo puede usar los recibos que subió
    const doc = id && (await req.payload.findByID({ collection: "documentos", id, depth: 0, disableErrors: true, overrideAccess: false, user: req.user, req }));
    if (!doc) throw financeError("No se encontró uno de los archivos. Vuelve a subirlo.");
  }
  return ids as number[];
}

/** Los que ya tenía y los nuevos. Los anteriores no se quitan. */
export function joinDocuments(current: unknown[] | null | undefined, added: number[]): number[] {
  const all = [...new Set([...(current ?? []).map(idOf), ...added])] as number[];
  if (all.length > MAX_DOCUMENTS) throw tooMany();
  return all;
}

/**
 * El mismo archivo ya está en otro movimiento o cuenta por pagar vigente: casi
 * siempre es el mismo gasto registrado dos veces. No avisa por la cuenta que se
 * está pagando, que lleva la factura de ese pago.
 */
export async function warnRepeated(req: PayloadRequest, documents: number[], except: { movement?: number | null; payable?: number | null }) {
  if (documents.length === 0) return;
  const all = { depth: 0, overrideAccess: true, req } as const;
  const { docs } = await req.payload.find({ collection: "documentos", where: { id: { in: documents } }, limit: MAX_DOCUMENTS, ...all });
  const prints = docs.map((d) => d.sha256).filter(Boolean);
  if (prints.length === 0) return;
  const same = (await req.payload.find({ collection: "documentos", where: { sha256: { in: prints } }, limit: 200, ...all })).docs.map((d) => d.id);
  const [movement, payable] = [
    (await req.payload.find({ collection: "movimientos", where: { and: [{ documents: { in: same } }, { state: { not_equals: "anulado" } }, ...(except.movement ? [{ id: { not_equals: except.movement } }] : [])] }, limit: 1, ...all })).docs[0],
    (await req.payload.find({ collection: "cuentas-por-pagar", where: { and: [{ documents: { in: same } }, { state: { equals: "vigente" } }, ...(except.payable ? [{ id: { not_equals: except.payable } }] : [])] }, limit: 1, ...all })).docs[0],
  ];
  if (!movement && !payable) return;
  // El personal solo ve lo suyo: no se le cuenta qué registró otra persona
  const detail = !canManageFinance(req.user)
    ? ""
    : movement
      ? ` en «${movement.concept}», del ${formatDay(movement.date)}, por ${formatMoney(movement.amount, movement.currency)}`
      : ` en la cuenta por pagar «${payable.concept}», por ${formatMoney(payable.total, payable.currency)}. Si es su pago, escoge esa cuenta al registrarlo`;
  throw financeError(`Este recibo ya está registrado${detail}.`, 409, { code: "recibo-repetido" });
}
