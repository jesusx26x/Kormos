import type { Endpoint } from "payload";
import { body, reply } from "./http";
import { formatMoney } from "./money";
import { KINDS } from "./ledger";
import { approveMovement, attachDocuments, correctMovement, registerMovement, voidMovement } from "./movements";
import { issueReceipt, sendReceipt } from "./receipts";
import type { Movimiento } from "@/payload-types";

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
  {
    path: "/:id/recibo",
    method: "post",
    handler: async (req) => {
      const m = await issueReceipt(req, req.routeParams?.id);
      return reply(req, { message: `Recibo ${m.receiptNumber} listo.`, number: m.receiptNumber, url: m.receiptPdf && typeof m.receiptPdf === "object" ? m.receiptPdf.url : null });
    },
  },
  {
    path: "/:id/enviar-recibo",
    method: "post",
    handler: async (req) => {
      await sendReceipt(req, req.routeParams?.id, await body(req));
      return reply(req, { message: "Correo enviado." });
    },
  },
];
