import { headersWithCors, type Endpoint, type PayloadRequest } from "payload";
import { formatMoney } from "./money";
import { KINDS } from "./ledger";
import { approveMovement, attachDocuments, correctMovement, registerMovement, voidMovement } from "./movements";
import type { Movimiento } from "@/payload-types";

const body = async (req: PayloadRequest): Promise<Record<string, unknown>> => {
  const data = await req.json?.().catch(() => null);
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
};
const reply = (req: PayloadRequest, data: object, status = 200) => Response.json(data, { status, headers: headersWithCors({ headers: new Headers({ "Cache-Control": "no-store" }), req }) });

const saved = (m: Movimiento) => ({ id: m.id, state: m.state, message: `${KINDS[m.kind].label} de ${formatMoney(m.amount, m.currency)} guardado.` });

export const movementEndpoints: Endpoint[] = [
  { path: "/registrar", method: "post", handler: async (req) => reply(req, saved(await registerMovement(req, await body(req))), 201) },
  { path: "/:id/corregir", method: "post", handler: async (req) => reply(req, saved(await correctMovement(req, req.routeParams?.id, await body(req))), 201) },
  {
    path: "/:id/anular",
    method: "post",
    handler: async (req) => {
      await voidMovement(req, req.routeParams?.id, await body(req));
      return reply(req, { message: "Anulado. Ya no cuenta en los saldos, y queda en el historial." });
    },
  },
  {
    path: "/:id/aprobar",
    method: "post",
    handler: async (req) => {
      await approveMovement(req, req.routeParams?.id, await body(req));
      return reply(req, { message: "Aprobado." });
    },
  },
  {
    path: "/:id/adjuntar",
    method: "post",
    handler: async (req) => {
      await attachDocuments(req, req.routeParams?.id, await body(req));
      return reply(req, { message: "Recibo agregado." });
    },
  },
];
