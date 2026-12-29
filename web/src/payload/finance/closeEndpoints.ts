import type { Endpoint } from "payload";
import { protectHeaders, readPrivateFile } from "../privateStorage";
import { accountantFiles, zipStream } from "./accountant";
import { closeMonth, reopenMonth } from "./closing";
import { financeStart, isMonth } from "./days";
import { body, reply } from "./http";
import { financeError, idOf, personName, requireFinance } from "./input";
import { renderReport } from "./pdf/report";
import { lastDay, monthDays } from "./period";
import { buildReport } from "./report";
import { reconcile } from "./reconcile";

/** /api/cierres/… */
export const closeEndpoints: Endpoint[] = [
  { path: "/cerrar", method: "post", handler: async (req) => reply(req, { id: (await closeMonth(req, await body(req))).id, message: "Mes cerrado. Su PDF quedó guardado." }, 201) },
  {
    path: "/:id/reabrir",
    method: "post",
    handler: async (req) => {
      await reopenMonth(req, req.routeParams?.id, await body(req));
      return reply(req, { message: "Mes reabierto. Ciérralo de nuevo al terminar." });
    },
  },
];

/** POST /api/finanzas/conciliar { account, movements, checked } */
export const reconcileEndpoint: Endpoint = {
  path: "/finanzas/conciliar",
  method: "post",
  handler: async (req) => {
    await reconcile(req, await body(req));
    return reply(req, { message: "Guardado." });
  },
};

/** GET /api/finanzas/contador?empresa=1&mes=2027-01: un ZIP con los datos y los recibos de un mes */
export const accountantEndpoint: Endpoint = {
  path: "/finanzas/contador",
  method: "get",
  handler: async (req) => {
    requireFinance(req);
    const [company, month] = [idOf(Number(req.searchParams.get("empresa"))), req.searchParams.get("mes")];
    if (!company || !isMonth(month) || month < financeStart().slice(0, 7) || month > lastDay().slice(0, 7)) throw financeError("Escoge la empresa y el mes.");
    const report = await buildReport(req.payload, { kind: "mes", ...monthDays(month) }, company);
    if (!report.company) throw financeError("No se encontró la empresa.", 404);
    // Con el mes cerrado va el PDF que se guardó ese día, no uno nuevo
    const { docs } = await req.payload.find({ collection: "cierres", where: { company: { equals: company }, month: { equals: month }, state: { equals: "cerrado" } }, limit: 1, depth: 1, overrideAccess: true });
    const saved = docs[0]?.pdf;
    const pdf = (saved && typeof saved === "object" && saved.filename && (await readPrivateFile(saved.filename).catch(() => null))) || (await renderReport(report, personName(req)));
    const { name, list } = await accountantFiles(req.payload, report, pdf);
    return new Response(zipStream(list), { headers: protectHeaders(new Headers({ "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"` })) });
  },
};
