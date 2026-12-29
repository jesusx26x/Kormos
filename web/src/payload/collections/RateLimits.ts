import type { CollectionConfig } from "payload";
import { nobody } from "../access";

/** Intentos recientes por ventana de tiempo (ver security/limits.ts). Uso interno; se borran solos. */
export const RateLimits: CollectionConfig = {
  slug: "limites",
  admin: { hidden: true },
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  timestamps: false,
  fields: [
    { name: "key", type: "text", required: true, unique: true },
    { name: "count", type: "number", required: true },
    { name: "expiresAt", type: "date", required: true, index: true },
  ],
};
