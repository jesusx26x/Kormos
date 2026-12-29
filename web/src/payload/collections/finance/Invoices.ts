import type { CollectionConfig } from "payload";
import { nobody } from "../../access";
import { FINANCE_GROUP, financeAccess, hiddenFromFinance } from "../../finance/access";
import { invoiceEndpoints } from "../../finance/invoiceEndpoints";
import { billFields, cell } from "./billFields";

/**
 * Facturas internas. Un borrador se cambia libremente; al emitirse recibe su
 * número, se guarda el PDF y ya nada la altera (lo impide también la base). Lo
 * cobrado no se escribe aquí: se suma de los ingresos enlazados.
 */
export const Invoices: CollectionConfig = {
  slug: "facturas",
  labels: { singular: "Factura interna", plural: "Facturas internas" },
  defaultSort: "-createdAt",
  admin: {
    group: FINANCE_GROUP,
    hidden: hiddenFromFinance,
    hideAPIURL: true,
    useAsTitle: "concept",
    defaultColumns: ["concept", "number", "client", "company", "date", "total", "state"],
    listSearchableFields: ["number", "concept", "clientName", "notes"],
    description: "Lo que se le cobra a cada cliente. El PDF sale como «Nota de cobro»: es un documento interno, no un comprobante fiscal.",
    components: {
      beforeListTable: ["/payload/admin/finance/InvoicesToolbar#InvoicesToolbar"],
      views: { edit: { root: { Component: "/payload/admin/finance/InvoiceDetail#InvoiceDetail" } } },
    },
  },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  endpoints: invoiceEndpoints,
  fields: [
    { name: "concept", label: "Concepto", type: "text", required: true },
    { name: "number", label: "Número", type: "text", unique: true },
    {
      name: "state",
      label: "Estado",
      type: "select",
      required: true,
      defaultValue: "borrador",
      index: true,
      options: [
        { label: "Borrador", value: "borrador" },
        { label: "Emitida", value: "emitida" },
        { label: "Anulada", value: "anulada" },
      ],
      admin: cell("InvoiceStateCell"),
    },
    { name: "quote", label: "Cotización", type: "relationship", relationTo: "cotizaciones", index: true, admin: { disableListColumn: true, disableListFilter: true } },
    ...billFields("facturas"),
  ],
};

/** El último número usado por cada empresa. Lo mueve solo finance/input.ts (nextNumber). */
export const Numbering: CollectionConfig = {
  slug: "numeraciones",
  labels: { singular: "Numeración", plural: "Numeraciones" },
  admin: { hidden: true },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  indexes: [{ fields: ["company", "type"], unique: true }],
  fields: [
    { name: "company", type: "relationship", relationTo: "empresas", required: true },
    {
      name: "type",
      type: "select",
      required: true,
      options: [
        { label: "Factura", value: "factura" },
        { label: "Cotización", value: "cotizacion" },
        { label: "Recibo", value: "recibo" },
      ],
    },
    { name: "last", type: "number", required: true },
  ],
};
