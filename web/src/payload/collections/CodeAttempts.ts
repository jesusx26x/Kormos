import type { CollectionConfig } from "payload";
import { nobody } from "../access";

/**
 * Intentos recientes con el código de dos pasos y códigos ya gastados (ver
 * twoStep/login.ts). `used` no se puede repetir: es lo que impide que dos
 * peticiones a la vez entren con el mismo código. Uso interno.
 */
export const CodeAttempts: CollectionConfig = {
  slug: "intentos-codigo",
  admin: { hidden: true },
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  fields: [
    { name: "userId", type: "number", required: true, index: true },
    { name: "used", type: "text", unique: true },
  ],
};
