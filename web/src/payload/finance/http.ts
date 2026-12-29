import { headersWithCors, type PayloadRequest } from "payload";
import { protectHeaders } from "../privateStorage";

/** El cuerpo de la petición como objeto; cualquier otra cosa cuenta como vacío. */
export const body = async (req: PayloadRequest): Promise<Record<string, unknown>> => {
  const data = await req.json?.().catch(() => null);
  return data && typeof data === "object" && !Array.isArray(data) ? data : {};
};
export const reply = (req: PayloadRequest, data: object, status = 200) => Response.json(data, { status, headers: headersWithCors({ headers: new Headers({ "Cache-Control": "no-store" }), req }) });

export const pdfReply = (data: Buffer, name: string) => new Response(new Uint8Array(data), { headers: protectHeaders(new Headers({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"` })) });
