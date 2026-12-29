import type { GlobalConfig } from "payload";
import { hiddenFromNonEditors, siteEditor } from "../access";
import { revalidateGlobal } from "../hooks";

/** Datos que piden las páginas legales y la medición de visitas. */
export const SiteLegal: GlobalConfig = {
  slug: "legal",
  label: "Legal y medición",
  admin: {
    hidden: hiddenFromNonEditors,
    group: "Ajustes",
    hideAPIURL: true,
    description: "Quién responde por los datos personales (aparece en las páginas legales y al pie de los correos) y la medición de visitas.",
  },
  access: { read: siteEditor, readVersions: siteEditor, update: siteEditor },
  versions: { max: 20 },
  hooks: revalidateGlobal(["legal"]),
  fields: [
    { name: "responsible", label: "Responsable", type: "text", admin: { description: "Nombre legal de la empresa o persona que responde por el sitio. Vacío, aparece «Grupo Arpad»." } },
    { name: "address", label: "Dirección", type: "text", admin: { description: "La ley pide que los correos con novedades lleven la dirección de quien los envía." } },
    { name: "email", label: "Correo para temas de privacidad", type: "email", admin: { description: "Donde alguien puede pedir ver, corregir o borrar sus datos. Vacío, se ofrece el WhatsApp." } },
    {
      name: "analyticsId",
      label: "Identificador de Google Analytics",
      type: "text",
      admin: {
        placeholder: "G-XXXXXXXXXX",
        description: "En Google Analytics: Administrar → Flujos de datos → tu sitio → «ID de medición». Al guardarlo aparece el aviso de cookies y se mide solo a quien lo acepte. Vacío, no se mide nada.",
      },
      hooks: { beforeValidate: [({ value }) => (typeof value === "string" ? value.trim().toUpperCase() || null : value)] },
      validate: (value: string | null | undefined) => !value || /^G-[A-Z0-9]{6,14}$/.test(value) || "Debe empezar por «G-», seguido de letras y números. Ej.: G-AB12CD34EF.",
    },
  ],
};
