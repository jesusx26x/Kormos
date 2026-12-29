import type { Endpoint } from "payload";
import { protectHeaders } from "../privateStorage";
import { idOf, personName, requireFinance } from "./input";
import { renderReport } from "./pdf/report";
import { periodFrom } from "./period";
import { buildReport, reportFileName } from "./report";
import { reportWorkbook } from "./reportSheets";

/** GET /api/finanzas/reporte?formato=pdf|excel&empresa=1&ver=mes&fecha=2027-01-01 (los mismos datos que la pantalla) */
export const reportEndpoint: Endpoint = {
  path: "/finanzas/reporte",
  method: "get",
  handler: async (req) => {
    requireFinance(req);
    const query = Object.fromEntries(req.searchParams ?? new URLSearchParams());
    const report = await buildReport(req.payload, periodFrom(query), idOf(Number(query.empresa)));
    const excel = query.formato === "excel";
    const data = excel ? reportWorkbook(report) : await renderReport(report, personName(req));
    const type = excel ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf";
    return new Response(new Uint8Array(data), {
      headers: protectHeaders(new Headers({ "Content-Type": type, "Content-Disposition": `${excel ? "attachment" : "inline"}; filename="${reportFileName(report, excel ? "xlsx" : "pdf")}"` })),
    });
  },
};
