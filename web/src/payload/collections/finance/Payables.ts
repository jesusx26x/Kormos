import type { CollectionConfig } from "payload";
import { nobody } from "../../access";
import { FINANCE_GROUP, financeAccess, hiddenFromFinance } from "../../finance/access";
import { CURRENCIES } from "../../finance/money";
import { payableEndpoints } from "../../finance/payableEndpoints";

const cell = (name: string) => ({ components: { Cell: `/payload/admin/finance/cells#${name}` } });

/**
 * Lo que las empresas deben. Se escribe solo por finance/payables.ts. Si está
 * pagada o vencida no se guarda: sale de sus pagos y de la fecha.
 */
export const Payables: CollectionConfig = {
  slug: "cuentas-por-pagar",
  labels: { singular: "Cuenta por pagar", plural: "Cuentas por pagar" },
  defaultSort: "-date",
  admin: {
    group: FINANCE_GROUP,
    hidden: hiddenFromFinance,
    hideAPIURL: true,
    useAsTitle: "concept",
    defaultColumns: ["concept", "supplier", "company", "date", "dueDate", "total", "state"],
    listSearchableFields: ["concept", "supplierDocument", "notes"],
    description: "Compras y trabajos que todavía no se han pagado, o se pagaron en parte. Cuentan en la caja al pagarse.",
    components: {
      beforeListTable: ["/payload/admin/finance/PayablesToolbar#PayablesToolbar"],
      views: { edit: { root: { Component: "/payload/admin/finance/PayableDetail#PayableDetail" } } },
    },
  },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  endpoints: payableEndpoints,
  fields: [
    { name: "concept", label: "Concepto", type: "text", required: true },
    { name: "supplier", label: "Se le debe a", type: "relationship", relationTo: "proveedores", required: true, index: true },
    { name: "company", label: "Empresa", type: "relationship", relationTo: "empresas", required: true, index: true },
    { name: "project", label: "Proyecto", type: "relationship", relationTo: "proyectos-clientes", index: true },
    { name: "category", label: "Categoría", type: "relationship", relationTo: "categorias-finanzas", required: true },
    { name: "date", label: "Fecha", type: "date", required: true, index: true, admin: { date: { pickerAppearance: "dayOnly" }, ...cell("DayCell") } },
    { name: "dueDate", label: "Vence", type: "date", index: true, admin: { date: { pickerAppearance: "dayOnly" }, ...cell("DayCell") } },
    { name: "total", label: "Total", type: "number", required: true, admin: cell("AmountCell") },
    { name: "currency", label: "Moneda", type: "select", required: true, defaultValue: "DOP", options: Object.entries(CURRENCIES).map(([value, { label }]) => ({ label, value })) },
    // Solo para estimar en pesos lo pendiente: al pagar manda la tasa del pago
    { name: "rate", label: "Tasa", type: "number", required: true, defaultValue: 1 },
    { name: "supplierDocument", label: "Comprobante del proveedor", type: "text" },
    { name: "notes", label: "Notas", type: "textarea" },
    { name: "documents", label: "Archivos", type: "relationship", relationTo: "documentos", hasMany: true, admin: { disableListColumn: true, disableListFilter: true } },
    { name: "hasDocument", label: "Tiene la factura del proveedor", type: "checkbox", defaultValue: false },
    {
      name: "state",
      label: "Estado",
      type: "select",
      required: true,
      defaultValue: "vigente",
      index: true,
      options: [
        { label: "Vigente", value: "vigente" },
        { label: "Anulada", value: "anulada" },
      ],
    },
    { name: "registeredByName", label: "Registró", type: "text", required: true },
    { name: "voidedByName", label: "Anuló", type: "text" },
    { name: "voidedAt", label: "Anulada el", type: "date" },
    { name: "voidReason", label: "Motivo de la anulación", type: "text", admin: { disableListColumn: true } },
    { name: "clientKey", type: "text", required: true, unique: true, admin: { hidden: true } },
  ],
};
