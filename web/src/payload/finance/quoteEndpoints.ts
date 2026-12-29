import type { Endpoint, PayloadRequest } from "payload";
import type { Cotizacione } from "@/payload-types";
import { body, pdfReply, reply } from "./http";
import { answerQuote, correctQuote, discardQuote, issueQuote, previewQuote, saveQuote, sendQuote, voidQuote } from "./quotes";

const idOf = (req: PayloadRequest) => req.routeParams?.id;
const saved = (q: Cotizacione, message = q.state === "borrador" ? "Borrador guardado." : `Cotización ${q.number} emitida.`) => ({ id: q.id, state: q.state, number: q.number ?? null, message });
const post = (path: string, handler: Endpoint["handler"]): Endpoint => ({ path, method: "post", handler });

export const quoteEndpoints: Endpoint[] = [
  post("/guardar", async (req) => reply(req, saved(await saveQuote(req, null, await body(req))), 201)),
  post("/:id/guardar", async (req) => reply(req, saved(await saveQuote(req, idOf(req), await body(req))))),
  post("/:id/emitir", async (req) => reply(req, saved(await issueQuote(req, idOf(req))))),
  post("/:id/aprobar", async (req) => reply(req, saved(await answerQuote(req, idOf(req), "aprobada", await body(req)), "Cotización aprobada. Ya se puede facturar."))),
  post("/:id/rechazar", async (req) => reply(req, saved(await answerQuote(req, idOf(req), "rechazada", await body(req)), "Cotización marcada como rechazada."))),
  post("/:id/corregir", async (req) => reply(req, saved(await correctQuote(req, idOf(req), await body(req))), 201)),
  post("/:id/anular", async (req) => {
    await voidQuote(req, idOf(req), await body(req));
    return reply(req, { message: "Cotización anulada. Queda en el historial con su PDF." });
  }),
  post("/:id/descartar", async (req) => {
    await discardQuote(req, idOf(req));
    return reply(req, { message: "Borrador borrado." });
  }),
  post("/:id/enviar", async (req) => {
    await sendQuote(req, idOf(req), await body(req));
    return reply(req, { message: "Correo enviado." });
  }),
  { path: "/:id/vista-previa", method: "get", handler: async (req) => pdfReply(await previewQuote(req, idOf(req)), "borrador.pdf") },
];
