import type { Endpoint, PayloadRequest } from "payload";
import { body, reply } from "./http";
import { attachToPayable, createPayable, updatePayable, voidPayable } from "./payables";

const idOf = (req: PayloadRequest) => req.routeParams?.id;
const post = (path: string, handler: Endpoint["handler"]): Endpoint => ({ path, method: "post", handler });

export const payableEndpoints: Endpoint[] = [
  post("/guardar", async (req) => reply(req, { id: (await createPayable(req, await body(req))).id, message: "Cuenta por pagar guardada." }, 201)),
  post("/:id/guardar", async (req) => reply(req, { id: (await updatePayable(req, idOf(req), await body(req))).id, message: "Cambios guardados." })),
  post("/:id/anular", async (req) => {
    await voidPayable(req, idOf(req), await body(req));
    return reply(req, { message: "Cuenta anulada. Queda en el historial." });
  }),
  post("/:id/adjuntar", async (req) => {
    await attachToPayable(req, idOf(req), await body(req));
    return reply(req, { message: "Archivo agregado." });
  }),
];
