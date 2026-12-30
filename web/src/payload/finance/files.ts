import type { PayloadRequest } from "payload";
import type { Documento } from "@/payload-types";
import { brandSender, documentEmail, emailConfigured } from "../emails";
import { readPrivateFile } from "../privateStorage";
import { financeError, textOf, type Input } from "./input";

/** Guarda un PDF generado aquí en el almacén privado, con las mismas reglas que un recibo subido. */
export async function storePdf(req: PayloadRequest, name: string, data: Buffer): Promise<number> {
  try {
    const doc = await req.payload.create({ collection: "documentos", data: {}, file: { data, mimetype: "application/pdf", name, size: data.length }, depth: 0, overrideAccess: true, req });
    return doc.id;
  } finally {
    // La petición sigue: el siguiente documento no debe heredar este archivo
    req.file = undefined;
  }
}

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;

type Mail = { to: string; pdf: Documento | number | null | undefined; company: { name: string; brand?: "arpad" | "kormos" | "aracena" | null; email?: string | null }; title: string; filename: string; summary: string };

export const recipient = (input: Input): string => {
  const to = textOf(input.to, 200);
  if (!to || !EMAIL.test(to)) throw financeError("Escribe un correo válido.");
  return to;
};

/** El correo al que se envió queda en la ficha del cliente, si no tenía: la próxima vez ya está escrito. */
export async function keepEmail(req: PayloadRequest, client: unknown, email: string) {
  if (!client || typeof client !== "object" || !("id" in client) || ("email" in client && client.email)) return;
  await req.payload.update({ collection: "clientes", id: client.id as number, data: { email }, depth: 0, overrideAccess: true, req });
}

/** Envía el PDF guardado, el mismo archivo que se ve en el panel. */
export async function mailPdf(req: PayloadRequest, { to, pdf, company, title, filename, summary }: Mail) {
  if (!emailConfigured()) throw financeError("El correo no está activo en este entorno. Descarga el PDF y envíalo tú.", 503);
  const doc = pdf && typeof pdf === "object" ? pdf : pdf ? await req.payload.findByID({ collection: "documentos", id: pdf, depth: 0, overrideAccess: true, req }) : null;
  const content = doc?.filename ? await readPrivateFile(doc.filename) : null;
  if (!content) throw financeError("No se pudo leer el PDF guardado. Inténtalo de nuevo.", 502);
  const { from, replyTo } = await brandSender(req.payload, company.brand);
  const { html, text } = documentEmail({ company: company.name, title, summary });
  try {
    await req.payload.sendEmail({ to, from, replyTo: company.email || replyTo, subject: `${title} · ${company.name}`, html, text, attachments: [{ filename, content, contentType: "application/pdf" }] });
  } catch (error) {
    req.payload.logger.error({ err: error, msg: "No se pudo enviar un documento por correo" });
    throw financeError("El correo no salió. Revisa la dirección e inténtalo de nuevo.", 502);
  }
}
