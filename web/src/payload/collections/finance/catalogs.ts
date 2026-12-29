import { APIError, type CollectionBeforeChangeHook, type CollectionSlug, type Where } from "payload";
import { catalog } from "../../finance/access";
import { validPercent } from "../../finance/billing";
import { BASE, CURRENCIES, formatMoney, MAX_CENTS } from "../../finance/money";

/** Un dato que ya usan los movimientos no puede cambiar: cambiaría el pasado. */
const lockOnceUsed =
  (field: string, label: string, usedIn: (id: number) => { collection: CollectionSlug; where: Where }): CollectionBeforeChangeHook =>
  async ({ data, originalDoc, operation, req }) => {
    const plain = (v: unknown) => (v && typeof v === "object" && "id" in v ? v.id : v);
    if (operation !== "update" || !(field in data) || plain(data[field]) === plain(originalDoc?.[field])) return data;
    const { totalDocs } = await req.payload.count({ ...usedIn(originalDoc.id), overrideAccess: true, req });
    if (totalDocs > 0) throw new APIError(`${label} no se puede cambiar: ya hay movimientos registrados. Crea una ficha nueva y desmarca «En uso» en esta.`, 400, null, true);
    return data;
  };

const depositField = (description: string) => ({
  name: "depositPercent",
  label: "Anticipo (%)",
  type: "number" as const,
  min: 0,
  max: 100,
  admin: { width: "50%", description },
  validate: (value: unknown) => value == null || value === 0 || validPercent(value) || "Escribe un porcentaje de 0 a 100, con hasta 2 decimales.",
});

/** Un monto en pesos dentro de una ficha. Se escribe como en el resto de finanzas y se guarda en centavos. */
const moneyField = (name: string, label: string, description: string) => ({
  name,
  label,
  type: "number" as const,
  admin: { width: "50%", description, components: { Field: "/payload/admin/finance/MoneyField#MoneyField", Cell: "/payload/admin/finance/cells#AmountCell" } },
  validate: (value: unknown) => value == null || (Number.isSafeInteger(value) && (value as number) > 0 && (value as number) <= MAX_CENTS) || "Escribe un monto mayor que cero, por ejemplo 150,000.00.",
});
const showMoney = (value: unknown) => (typeof value === "number" ? formatMoney(value) : "vacío");

const contactFields = [
  {
    type: "row" as const,
    fields: [
      { name: "phone", label: "Teléfono", type: "text" as const, admin: { width: "50%" } },
      { name: "email", label: "Correo", type: "email" as const, admin: { width: "50%" } },
    ],
  },
  { name: "address", label: "Dirección", type: "textarea" as const, admin: { rows: 2 } },
  { name: "taxId", label: "RNC o cédula", type: "text" as const, admin: { description: "Opcional." } },
  { name: "notes", label: "Notas", type: "textarea" as const },
];
const contactTracked = [
  { name: "name", label: "Nombre" },
  { name: "phone", label: "Teléfono" },
  { name: "email", label: "Correo" },
  { name: "taxId", label: "RNC o cédula" },
];

export const Companies = catalog({
  slug: "empresas",
  labels: { singular: "Empresa", plural: "Empresas" },
  admin: { defaultColumns: ["name", "legalName", "active"], description: "Datos de cada empresa para sus documentos. Son privados: el sitio no los muestra." },
  tracked: [
    { name: "name", label: "Nombre" },
    { name: "legalName", label: "Razón social" },
    { name: "taxId", label: "RNC" },
    { name: "documentPrefix", label: "Siglas para numerar" },
    { name: "depositPercent", label: "Anticipo (%)" },
    { name: "paymentInfo", label: "Cómo pagar" },
  ],
  fields: [
    { name: "name", label: "Nombre", type: "text", required: true, unique: true },
    {
      name: "brand",
      label: "Marca del sitio",
      type: "select",
      options: [
        { label: "Arpad Studio", value: "arpad" },
        { label: "Kormós", value: "kormos" },
        { label: "Aracena Studio", value: "aracena" },
      ],
      admin: { description: "Define el logotipo y el color en las pantallas y documentos." },
    },
    { name: "legalName", label: "Razón social", type: "text", admin: { description: "Déjalo vacío hasta que la empresa esté registrada." } },
    { name: "taxId", label: "RNC", type: "text", admin: { description: "Déjalo vacío hasta que lo tenga." } },
    {
      type: "row",
      fields: [
        { name: "phone", label: "Teléfono", type: "text", admin: { width: "50%" } },
        { name: "email", label: "Correo", type: "email", admin: { width: "50%" } },
      ],
    },
    { name: "instagram", label: "Usuario de Instagram", type: "text", admin: { description: "Sin @. Sale en las cotizaciones, igual que el teléfono, el correo y la dirección." } },
    { name: "address", label: "Dirección", type: "textarea", admin: { rows: 2 } },
    {
      type: "row",
      fields: [
        {
          name: "documentPrefix",
          label: "Siglas para numerar",
          type: "text",
          unique: true,
          admin: { width: "50%", description: "De 2 a 5 letras mayúsculas. Con KOR, las facturas salen FAC-KOR-0001." },
          validate: (value: unknown) => !value || /^[A-Z]{2,5}$/.test(String(value)) || "Escribe de 2 a 5 letras mayúsculas, sin acentos.",
        },
        depositField("Lo que se pide al iniciar. Aparece en cada factura nueva y ahí se puede cambiar."),
      ],
    },
    { name: "paymentInfo", label: "Cómo pagar", type: "textarea", admin: { rows: 3, description: "Banco, cuenta y titular. Sale en las facturas internas." } },
  ],
});

export const Accounts = catalog({
  slug: "cuentas",
  labels: { singular: "Cuenta", plural: "Cuentas" },
  admin: {
    defaultColumns: ["name", "type", "bank", "currency", "active"],
    description: "Dónde está el dinero. Las tres empresas pueden usar la misma cuenta: cada movimiento dice de cuál es.",
  },
  tracked: [
    { name: "name", label: "Nombre" },
    { name: "type", label: "Tipo" },
    { name: "bank", label: "Banco" },
    { name: "currency", label: "Moneda" },
    { name: "lastDigits", label: "Últimos 4 dígitos" },
    { name: "holder", label: "Titular" },
  ],
  hooks: { beforeChange: [lockOnceUsed("currency", "La moneda", (id) => ({ collection: "libro", where: { account: { equals: id } } }))] },
  fields: [
    { name: "name", label: "Nombre", type: "text", required: true, unique: true, admin: { description: "Como la reconocen, por ejemplo «Cuenta común» o «Caja chica»." } },
    {
      type: "row",
      fields: [
        {
          name: "type",
          label: "Tipo",
          type: "select",
          required: true,
          defaultValue: "banco",
          options: [
            { label: "Cuenta de banco", value: "banco" },
            { label: "Efectivo o caja chica", value: "efectivo" },
            { label: "Tarjeta de crédito", value: "tarjeta" },
          ],
          admin: { width: "50%" },
        },
        {
          name: "currency",
          label: "Moneda",
          type: "select",
          required: true,
          defaultValue: BASE,
          options: Object.entries(CURRENCIES).map(([value, { label }]) => ({ label, value })),
          admin: { width: "50%", description: "No se puede cambiar después del primer movimiento." },
        },
      ],
    },
    {
      type: "row",
      fields: [
        { name: "bank", label: "Banco", type: "text", admin: { width: "50%" } },
        {
          name: "lastDigits",
          label: "Últimos 4 dígitos",
          type: "text",
          admin: { width: "50%", description: "Solo los últimos 4: el número completo no hace falta." },
          validate: (value: unknown) => !value || /^\d{4}$/.test(String(value)) || "Escribe solo los últimos 4 dígitos.",
        },
      ],
    },
    { name: "holder", label: "Titular", type: "text" },
    { name: "notes", label: "Notas", type: "textarea" },
  ],
});

export const FinanceCategories = catalog({
  slug: "categorias-finanzas",
  labels: { singular: "Categoría de finanzas", plural: "Categorías de finanzas" },
  admin: { defaultColumns: ["name", "type", "active"] },
  tracked: [
    { name: "name", label: "Nombre" },
    { name: "type", label: "Es para" },
  ],
  hooks: { beforeChange: [lockOnceUsed("type", "El tipo", (id) => ({ collection: "libro", where: { category: { equals: id } } }))] },
  fields: [
    { name: "name", label: "Nombre", type: "text", required: true },
    {
      name: "type",
      label: "Es para",
      type: "select",
      required: true,
      defaultValue: "gasto",
      index: true,
      options: [
        { label: "Gastos", value: "gasto" },
        { label: "Ingresos", value: "ingreso" },
      ],
    },
  ],
});

export const Clients = catalog({
  slug: "clientes",
  labels: { singular: "Cliente", plural: "Clientes" },
  admin: { defaultColumns: ["name", "phone", "email", "active"], listSearchableFields: ["name", "phone", "email"] },
  tracked: contactTracked,
  fields: [{ name: "name", label: "Nombre", type: "text", required: true, index: true }, ...contactFields],
});

export const Suppliers = catalog({
  slug: "proveedores",
  labels: { singular: "Proveedor", plural: "Proveedores" },
  admin: { defaultColumns: ["name", "phone", "email", "active"], listSearchableFields: ["name", "phone", "email"], description: "También se crean solos al escribir un nombre nuevo en un gasto." },
  tracked: contactTracked,
  fields: [{ name: "history", type: "ui", admin: { components: { Field: "/payload/admin/finance/ProjectLink#SupplierLink" } } }, { name: "name", label: "Nombre", type: "text", required: true, index: true }, ...contactFields],
});

/** Proyectos con cliente y dinero. Nada que ver con "Proyectos", que es el portafolio público del sitio. */
export const ClientProjects = catalog({
  slug: "proyectos-clientes",
  labels: { singular: "Proyecto de cliente", plural: "Proyectos de clientes" },
  admin: {
    defaultColumns: ["name", "company", "client", "status", "active"],
    description: "Los trabajos contratados de 2027 en adelante. Son privados: el portafolio del sitio está aparte, en Proyectos.",
  },
  tracked: [
    { name: "name", label: "Nombre" },
    { name: "company", label: "Empresa" },
    { name: "client", label: "Cliente" },
    { name: "status", label: "Estado" },
    { name: "depositPercent", label: "Anticipo (%)" },
    { name: "price", label: "Precio acordado", format: showMoney },
    { name: "budget", label: "Presupuesto de gastos", format: showMoney },
  ],
  hooks: { beforeChange: [lockOnceUsed("company", "La empresa", (id) => ({ collection: "libro", where: { project: { equals: id } } }))] },
  fields: [
    { name: "finance", type: "ui", admin: { components: { Field: "/payload/admin/finance/ProjectLink#ProjectLink" } } },
    { name: "name", label: "Nombre", type: "text", required: true, index: true },
    {
      type: "row",
      fields: [
        { name: "company", label: "Empresa", type: "relationship", relationTo: "empresas", required: true, index: true, admin: { width: "50%", allowCreate: false } },
        { name: "client", label: "Cliente", type: "relationship", relationTo: "clientes", index: true, admin: { width: "50%" } },
      ],
    },
    {
      type: "row",
      fields: [
        {
          name: "status",
          label: "Estado",
          type: "select",
          required: true,
          defaultValue: "en-curso",
          index: true,
          options: [
            { label: "En curso", value: "en-curso" },
            { label: "En pausa", value: "en-pausa" },
            { label: "Terminado", value: "terminado" },
            { label: "Cancelado", value: "cancelado" },
          ],
          admin: { width: "50%" },
        },
        { name: "startDate", label: "Fecha de inicio", type: "date", admin: { width: "50%", date: { pickerAppearance: "dayOnly", displayFormat: "d 'de' MMMM 'de' yyyy" } } },
      ],
    },
    {
      type: "row",
      fields: [
        moneyField("price", "Precio acordado", "En pesos: lo que pagará el cliente por todo el trabajo. Si es en dólares, conviértelo a la tasa del día."),
        moneyField("budget", "Presupuesto de gastos", "En pesos: lo que se espera gastar. El panel avisa antes de pasarse."),
      ],
    },
    depositField("Solo si este proyecto acordó algo distinto a lo normal de su empresa."),
    { name: "notes", label: "Notas", type: "textarea" },
  ],
});
