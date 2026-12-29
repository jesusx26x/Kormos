import type { GlobalConfig } from "payload";
import { anyone, hiddenFromNonEditors, siteEditor } from "../access";
import { revalidateGlobal } from "../hooks";

/** Preguntas frecuentes de la página de paquetes de Aracena. */
export const AracenaFaq: GlobalConfig = {
  slug: "preguntas-aracena",
  label: "Preguntas frecuentes (Aracena)",
  admin: { hidden: hiddenFromNonEditors, group: "Arpad y Aracena", hideAPIURL: true },
  access: { read: anyone, update: siteEditor },
  hooks: revalidateGlobal(["paquetes"]),
  fields: [
    {
      name: "items",
      label: "Preguntas",
      labels: { singular: "Pregunta", plural: "Preguntas" },
      type: "array",
      fields: [
        { name: "question", label: "Pregunta", type: "text", required: true, localized: true },
        { name: "answer", label: "Respuesta", type: "textarea", required: true, localized: true },
      ],
    },
  ],
};
