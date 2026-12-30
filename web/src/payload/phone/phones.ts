import crypto from "node:crypto";
import type { Payload, PayloadRequest } from "payload";
import type { Celulare } from "@/payload-types";
import { readSubscription, sendNotice, type Notice, type Subscription } from "./push";

export const MAX_PHONES = 5;

/** Un mismo celular puede servir a dos personas, pero cada una lo tiene una sola vez. */
export const phoneKey = (userId: number, endpoint: string) => crypto.createHash("sha256").update(`${userId}:${endpoint}`).digest("hex");

export const phonesOf = async (payload: Payload, userId: number) =>
  (await payload.find({ collection: "celulares", where: { userId: { equals: userId } }, sort: "createdAt", pagination: false, overrideAccess: true })).docs;

/** Al quitar los dos pasos o borrar a alguien, sus celulares dejan de recibir avisos. */
export async function forgetPhones(payload: Payload, userId: number, req?: PayloadRequest) {
  await payload.delete({ collection: "celulares", where: { userId: { equals: userId } }, overrideAccess: true, req });
  await forgetEntries(payload, userId, req);
}

/** Un aviso ya enviado a un celular que se quita deja de servir para aprobar. */
export const forgetEntries = (payload: Payload, userId: number, req?: PayloadRequest) =>
  payload.delete({ collection: "entradas-pendientes", where: { userId: { equals: userId } }, overrideAccess: true, req });

function open(payload: Payload, phone: Celulare): Subscription | null {
  try {
    return readSubscription(JSON.parse(payload.decrypt(phone.subscription)));
  } catch {
    return null;
  }
}

/** Manda el aviso a todos los celulares a la vez y dice a cuántos llegó. Los que ya no existen se borran. */
export async function notifyPhones(payload: Payload, phones: Celulare[], notice: Notice, ttlSeconds: number) {
  const results = await Promise.all(
    phones.map(async (phone) => {
      const subscription = open(payload, phone);
      const result = subscription ? await sendNotice(payload, subscription, notice, ttlSeconds) : "gone";
      if (result === "gone") await payload.delete({ collection: "celulares", where: { id: { equals: phone.id } }, overrideAccess: true });
      return result;
    }),
  );
  return results.filter((r) => r === "sent").length;
}
