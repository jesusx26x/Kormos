import type { CollectionConfig } from "payload";
import { nobody } from "../access";

/** Entradas que esperan la respuesta del celular (ver phone/approvals.ts). Duran minutos y se borran solas. */
export const PendingEntries: CollectionConfig = {
  slug: "entradas-pendientes",
  admin: { hidden: true },
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  timestamps: false,
  fields: [
    { name: "userId", type: "number", required: true },
    // Dos claves distintas, y solo su huella: con la de quien espera no se puede aprobar
    { name: "waitHash", type: "text", required: true, unique: true },
    { name: "approveHash", type: "text", required: true, unique: true },
    { name: "number", type: "text", required: true },
    { name: "status", type: "text", required: true },
    { name: "from", type: "text", required: true },
    { name: "expiresAt", type: "date", required: true, index: true },
  ],
};
