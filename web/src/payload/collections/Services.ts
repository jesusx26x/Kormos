import type { CollectionConfig } from "payload";
import { hiddenFromNonEditors, publishedOrSiteEditor, siteEditor } from "../access";
import { DRAG_HINT, brandField, previewField, publishedField, quickFilters, readyField } from "../fields";
import { revalidateCollection } from "../hooks";

/** Servicios de cada marca (hoy los muestra Arpad: inicio y página de servicios). */
export const Services: CollectionConfig = {
  slug: "servicios",
  labels: { singular: "Servicio", plural: "Servicios" },
  orderable: true,
  defaultSort: "_order",
  // Historial de cambios: cada guardado queda en "Versiones" y se puede restaurar
  versions: { maxPerDoc: 20 },
  admin: {
    hidden: hiddenFromNonEditors,
    group: "Arpad y Aracena",
    useAsTitle: "title",
    defaultColumns: ["preview", "brand", "published"],
    hideAPIURL: true,
    components: { beforeListTable: quickFilters([], DRAG_HINT) },
    description: "Servicios que aparecen en el inicio y en la página de servicios.",
  },
  access: { read: publishedOrSiteEditor, readVersions: siteEditor, create: siteEditor, update: siteEditor, delete: siteEditor },
  hooks: revalidateCollection(["servicios"]),
  fields: [
    { name: "title", label: "Nombre", type: "text", required: true, localized: true, admin: { description: 'Ej.: "Diseño de interiores"' } },
    {
      name: "summary",
      label: "Resumen",
      type: "textarea",
      required: true,
      localized: true,
      maxLength: 160,
      admin: { rows: 2, description: "Una frase corta. Aparece en la lista de servicios del inicio." },
    },
    {
      name: "text",
      label: "Descripción",
      type: "textarea",
      required: true,
      localized: true,
      admin: { rows: 4, description: "Aparece en la pestaña del servicio." },
    },
    {
      name: "includes",
      label: "Qué incluye",
      type: "text",
      hasMany: true,
      localized: true,
      admin: { description: "Escribe cada punto y pulsa Enter." },
    },
    {
      name: "idealFor",
      label: "Ideal para",
      type: "text",
      localized: true,
      admin: { description: 'Ej.: "salas, cocinas, habitaciones y baños."' },
    },
    { name: "image", label: "Foto", type: "upload", relationTo: "fotos", required: true },
    readyField,
    previewField("Servicio"),
    brandField(),
    publishedField,
  ],
};
