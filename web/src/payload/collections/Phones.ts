import type { CollectionConfig } from "payload";
import { nobody } from "../access";

/** Celulares que reciben el aviso para aprobar una entrada (ver phone/). Uso interno: la dirección de envío va cifrada. */
export const Phones: CollectionConfig = {
  slug: "celulares",
  admin: { hidden: true },
  access: { read: nobody, create: nobody, update: nobody, delete: nobody },
  fields: [
    { name: "userId", type: "number", required: true, index: true },
    { name: "key", type: "text", required: true, unique: true },
    { name: "label", type: "text", required: true },
    { name: "subscription", type: "text", required: true },
  ],
};
