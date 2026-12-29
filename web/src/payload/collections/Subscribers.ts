import crypto from "node:crypto";
import type { CollectionConfig, PayloadHandler } from "payload";
import { hiddenFromNonEditors, siteEditor } from "../access";
import { workbook } from "../finance/xlsx";
import { canEditSite } from "../roles";

const BRAND_NAMES = { arpad: "Arpad Studio", kormos: "Kormós", aracena: "Aracena Studio" } as const;
const STATUS_NAMES = { pendiente: "Por confirmar", activo: "Activo", baja: "De baja" } as const;
// Día en República Dominicana: con la fecha UTC, quien se suscribe de noche salía al día siguiente
const drDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" });
const day = (iso: string) => drDay.format(new Date(iso));

/** Lista en Excel, con los activos, los que faltan por confirmar y los dados de baja. */
const exportList: PayloadHandler = async (req) => {
  if (!canEditSite(req.user)) return Response.json({ message: "Tu usuario no puede descargar la lista." }, { status: req.user ? 403 : 401 });
  const { docs } = await req.payload.find({ collection: "suscriptores", limit: 0, pagination: false, sort: "createdAt", req });
  const date = (iso?: string | null) => (iso ? { day: day(iso) } : null);
  const heads = ["Correo", "Desde", "Estado", "Fecha de suscripción", "Fecha de baja", "Cupón", "Código del cupón"];
  // Un .xlsx y no un CSV: ahí un correo escrito como «=fórmula» se ejecutaría al abrirlo
  const file = workbook([
    {
      name: "Suscriptores",
      widths: [36, 18, 16, 20, 16, 10, 18],
      frozen: 1,
      rows: [
        heads.map((head) => ({ head })),
        ...docs.map((d) => [d.email, d.brand ? BRAND_NAMES[d.brand] : null, STATUS_NAMES[d.status], date(d.createdAt), date(d.unsubscribedAt), d.couponNumber ? { count: d.couponNumber } : null, d.couponCode]),
      ],
    },
  ]);
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="suscriptores.xlsx"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
};

/**
 * Personas que dejaron su correo en el pie del sitio. Se crean solo desde el
 * formulario (acción del servidor), nunca por la API pública.
 */
export const Subscribers: CollectionConfig = {
  slug: "suscriptores",
  labels: { singular: "Suscriptor", plural: "Suscriptores" },
  admin: {
    hidden: hiddenFromNonEditors,
    group: "Contactos",
    useAsTitle: "email",
    defaultColumns: ["email", "brand", "status", "couponNumber", "createdAt"],
    hideAPIURL: true,
    description:
      "Correos que dejaron en el pie del sitio. Solo reciben avisos los activos: quien se suscribe confirma desde un correo, y quien se da de baja no recibe más.",
    components: {
      beforeListTable: [
        "/payload/admin/ExportButton#ExportButton",
        {
          path: "/payload/admin/QuickFilters#QuickFilters",
          clientProps: {
            filters: [
              { label: "Todos" },
              { label: "Activos", where: { status: "activo" } },
              { label: "Por confirmar", where: { status: "pendiente" } },
              { label: "De baja", where: { status: "baja" } },
            ],
          },
        },
      ],
    },
  },
  // Sin "Agregar" en el panel: un alta a mano se saltaría la confirmación por
  // correo. El formulario del sitio crea con overrideAccess y no le afecta.
  access: { read: siteEditor, create: () => false, update: siteEditor, delete: siteEditor },
  endpoints: [{ path: "/exportar", method: "get", handler: exportList }],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data?.email) data.email = String(data.email).trim().toLowerCase();
        return data;
      },
    ],
    beforeChange: [
      ({ data, operation, originalDoc }) => {
        if (operation === "create" && !data.token) data.token = crypto.randomBytes(24).toString("base64url");
        if (data.status === "baja" && originalDoc?.status !== "baja") data.unsubscribedAt = new Date().toISOString();
        if (data.status && data.status !== "baja" && originalDoc?.status === "baja") data.unsubscribedAt = null;
        return data;
      },
    ],
  },
  fields: [
    { name: "email", label: "Correo", type: "email", required: true, unique: true, index: true },
    {
      name: "brand",
      label: "Desde",
      type: "select",
      options: [
        { label: "Arpad Studio", value: "arpad" },
        { label: "Kormós", value: "kormos" },
        { label: "Aracena Studio", value: "aracena" },
      ],
      admin: { description: "En qué parte del sitio se suscribió." },
    },
    {
      name: "status",
      label: "Estado",
      type: "select",
      required: true,
      // El formulario del sitio guarda "pendiente" de forma explícita. Aquí sigue
      // "activo" porque cambiar el valor por defecto obliga a SQLite a rehacer la
      // tabla y el ajuste automático en local falla
      defaultValue: "activo",
      index: true,
      options: [
        { label: "Por confirmar", value: "pendiente" },
        { label: "Activo", value: "activo" },
        { label: "De baja", value: "baja" },
      ],
      admin: { position: "sidebar", description: "Por confirmar: todavía no pulsó el botón del correo de confirmación." },
    },
    { name: "unsubscribedAt", label: "Fecha de baja", type: "date", admin: { position: "sidebar", readOnly: true } },
    {
      name: "couponNumber",
      label: "Cupón de promoción",
      type: "number",
      unique: true,
      index: true,
      admin: {
        position: "sidebar",
        readOnly: true,
        description: "Número del cupón de la promoción de lanzamiento (1 = el primero en confirmar). Vacío: no tiene cupón.",
      },
    },
    {
      name: "couponCode",
      label: "Código del cupón",
      type: "text",
      admin: { position: "sidebar", readOnly: true, description: "Aparece en el cupón: compáralo con la captura que envían por WhatsApp." },
    },
    // Envío del cupón por correo: si falló, se reintenta al volver a confirmar
    { name: "couponSentAt", type: "date", admin: { hidden: true } },
    // Último correo de confirmación: evita reenviarlo cada vez que alguien repite el formulario
    { name: "confirmationSentAt", type: "date", admin: { hidden: true } },
    // Enlace personal para confirmar y para darse de baja desde el correo
    { name: "token", type: "text", unique: true, index: true, admin: { hidden: true } },
  ],
};
