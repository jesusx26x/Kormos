import type { Endpoint, PayloadRequest } from "payload";
import type { Factura } from "@/payload-types";
import { body, pdfReply, reply } from "./http";
import { correctInvoice, discardInvoice, issueInvoice, linkPayment, previewInvoice, saveInvoice, sendInvoice, voidInvoice } from "./invoices";

const idOf = (req: PayloadRequest) => req.routeParams?.id;
const saved = (f: Factura) => ({ id: f.id, state: f.state, number: f.number ?? null, message: f.state === "emitida" ? `Factura ${f.number} emitida.` : "Borrador guardado." });
const post = (path: string, handler: Endpoint["handler"]): Endpoint => ({ path, method: "post", handler });

export const invoiceEndpoints: Endpoint[] = [
  post("/guardar", async (req) => reply(req, saved(await saveInvoice(req, null, await body(req))), 201)),
  post("/:id/guardar", async (req) => reply(req, saved(await saveInvoice(req, idOf(req), await body(req))))),
  post("/:id/emitir", async (req) => reply(req, saved(await issueInvoice(req, idOf(req))))),
  post("/:id/corregir", async (req) => reply(req, saved(await correctInvoice(req, idOf(req), await body(req))), 201)),
  post("/:id/anular", async (req) => {
    await voidInvoice(req, idOf(req), await body(req));
    return reply(req, { message: "Factura anulada. Queda en el historial con su PDF." });
  }),
  post("/:id/descartar", async (req) => {
    await discardInvoice(req, idOf(req));
    return reply(req, { message: "Borrador borrado." });
  }),
  post("/:id/enlazar", async (req) => {
    await linkPayment(req, idOf(req), await body(req));
    return reply(req, { message: "Cobro aplicado a la factura." });
  }),
  post("/:id/enviar", async (req) => {
    await sendInvoice(req, idOf(req), await body(req));
    return reply(req, { message: "Correo enviado." });
  }),
  { path: "/:id/vista-previa", method: "get", handler: async (req) => pdfReply(await previewInvoice(req, idOf(req)), "borrador.pdf") },
];
