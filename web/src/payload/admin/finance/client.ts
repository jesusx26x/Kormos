"use client";

import { documentTooBigMessage, MAX_DOCUMENT_BYTES } from "../../storageLimits";

export class RequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "No se pudo completar. Inténtalo de nuevo.");

const OFFLINE = "No hay conexión. Lo que escribiste sigue aquí: inténtalo de nuevo cuando vuelva la señal.";

async function send<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, { method: "POST", credentials: "include", ...init }).catch(() => {
    throw new RequestError(OFFLINE);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = data?.errors?.[0];
    if (res.status === 401) throw new RequestError("Tu sesión terminó. Entra de nuevo en otra pestaña y vuelve a guardar: lo que escribiste sigue aquí.");
    throw new RequestError(error?.data?.errors?.[0]?.message ?? error?.message ?? "No se pudo guardar. Inténtalo de nuevo.", error?.data?.code);
  }
  return data as T;
}

const post = <T extends object>(path: string, body: object) => send<T>(`/api/${path}`, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const postMovement = <T extends object>(path: string, body: object) => post<T>(`movimientos/${path}`, body);
/** Cotización o factura: las dos responden a los mismos pasos. */
export const postBill = <T extends object>(slug: "cotizaciones" | "facturas", path: string, body: object) => post<T>(`${slug}/${path}`, body);

export const postClosing = (path: string, body: object) => post<{ message: string }>(`cierres/${path}`, body);
export const postReconcile = (body: object) => post<{ message: string }>("finanzas/conciliar", body);
export const postPayable = <T extends object>(path: string, body: object) => post<T>(`cuentas-por-pagar/${path}`, body);

const MAX_SIDE = 2000;

/**
 * Las fotos del celular pesan de 3 a 12 MB: se reducen aquí, antes de gastar datos
 * y espacio, sin que deje de leerse el recibo. También convierte las de iPhone (HEIC)
 * cuando el navegador sabe abrirlas.
 */
async function shrink(file: File): Promise<File> {
  if (file.type === "application/pdf") return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) {
    if (/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    throw new RequestError("No se pudo abrir esa foto. Tómala con el botón «Tomar foto» o envíala como JPG.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return file;
  // Un PNG transparente quedaría negro al pasar a JPG
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.82));
  if (!blob || (blob.size >= file.size && file.type === "image/jpeg")) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

export type Receipt = { id: number; name: string; url: string; image: boolean };

export async function uploadReceipt(original: File): Promise<Receipt> {
  const file = await shrink(original);
  if (file.size > MAX_DOCUMENT_BYTES) throw new RequestError(documentTooBigMessage(file.size));
  const form = new FormData();
  form.set("file", file);
  const { doc } = await send<{ doc: { id: number; url: string; mimeType: string } }>("/api/documentos?depth=0", { body: form });
  return { id: doc.id, name: original.name, url: doc.url, image: doc.mimeType.startsWith("image/") };
}

const LAST = "finanzas:ultimo";
/** Lo último que usó esta persona en este aparato: ahorra dos toques en cada gasto. */
export function readLast(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LAST) ?? "{}");
  } catch {
    return {};
  }
}
export function saveLast(change: Record<string, string>) {
  try {
    localStorage.setItem(LAST, JSON.stringify({ ...readLast(), ...change }));
  } catch {
    // Sin espacio o en modo privado: solo se pierde la comodidad
  }
}
