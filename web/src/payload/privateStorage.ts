import fs from "node:fs/promises";
import path from "node:path";
import { get, put } from "@vercel/blob";
import type { Adapter } from "@payloadcms/plugin-cloud-storage/types";

/**
 * Almacén privado de Vercel Blob para recibos y facturas. El conector oficial
 * de Payload solo admite almacenes públicos. Aquí el archivo no tiene enlace
 * propio: se pide a /api/documentos/file/..., Payload comprueba el permiso y
 * solo entonces el servidor lo lee del almacén y lo entrega.
 */
export const privateBlobAuth = () => {
  // Al conectar el almacén con el prefijo DOCUMENTOS, Vercel crea una de estas dos
  // variables: una clave fija, o solo el número del almacén (el permiso lo da el
  // propio proyecto en cada petición, sin clave que se pueda filtrar).
  const token = process.env.DOCUMENTOS_READ_WRITE_TOKEN;
  if (token) return { token };
  const storeId = process.env.DOCUMENTOS_STORE_ID;
  return storeId ? { storeId } : null;
};
export const privateBlobConnected = () => privateBlobAuth() !== null;

/** Publicado y sin el almacén privado conectado, un recibo se perdería: es mejor no aceptarlo. */
export const privateStorageReady = () => privateBlobConnected() || !process.env.VERCEL;

/** El navegador no guarda copia ni interpreta el archivo como otra cosa. */
export function protectHeaders(headers: Headers) {
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Robots-Tag", "noindex");
  return headers;
}

export const privateBlobAdapter: Adapter = ({ prefix = "" }) => ({
  name: "vercel-blob-privado",
  handleUpload: async ({ file, storageFilePath }) => {
    await put(storageFilePath, file.buffer, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: file.mimeType,
      ...privateBlobAuth(),
    });
  },
  // Los documentos no se borran (ver collections/Documents.ts)
  handleDelete: () => {
    throw new Error("Los documentos no se borran.");
  },
  staticHandler: async (req, { params: { filename } }) => {
    const file = await get(prefix ? `${prefix}/${filename}` : filename, { access: "private", ...privateBlobAuth() });
    if (!file || file.statusCode !== 200) return new Response(null, { status: 404 });
    const headers = protectHeaders(new Headers({ "Content-Type": file.blob.contentType, "Content-Length": String(file.blob.size) }));
    return new Response(file.stream, { headers });
  },
});

/** El contenido de un documento, para adjuntarlo a un correo. Quien llama ya comprobó el permiso. */
export async function readPrivateFile(filename: string): Promise<Buffer | null> {
  if (!privateBlobConnected()) return fs.readFile(path.resolve(process.cwd(), "uploads/documentos", path.basename(filename))).catch(() => null);
  const file = await get(filename, { access: "private", ...privateBlobAuth() });
  return file?.statusCode === 200 ? Buffer.from(await new Response(file.stream).arrayBuffer()) : null;
}
