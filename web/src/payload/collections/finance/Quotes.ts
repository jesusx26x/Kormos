import type { CollectionConfig } from "payload";
import { nobody } from "../../access";
import { FINANCE_GROUP, financeAccess, hiddenFromFinance } from "../../finance/access";
import { quoteEndpoints } from "../../finance/quoteEndpoints";
import { billFields, cell } from "./billFields";

/**
 * Cotizaciones. No mueven dinero. Al emitirse reciben su número y ya no cambian;
 * de una aprobada salen una o varias facturas (campo «quote» de la factura).
 */
export const Quotes: CollectionConfig = {
  slug: "cotizaciones",
  labels: { singular: "Cotización", plural: "Cotizaciones" },
  defaultSort: "-createdAt",
  admin: {
    group: FINANCE_GROUP,
    hidden: hiddenFromFinance,
    hideAPIURL: true,
    useAsTitle: "concept",
    defaultColumns: ["concept", "number", "client", "company", "date", "total", "state"],
    listSearchableFields: ["number", "concept", "clientName", "notes"],
    description: "Lo que se le propone a cada cliente. Cuando la aprueba, se factura sin volver a escribirla.",
    components: {
      beforeListTable: ["/payload/admin/finance/QuotesToolbar#QuotesToolbar"],
      views: { edit: { root: { Component: "/payload/admin/finance/QuoteDetail#QuoteDetail" } } },
    },
  },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  endpoints: quoteEndpoints,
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
        { label: "Esperando respuesta", value: "emitida" },
        { label: "Aprobada", value: "aprobada" },
        { label: "Rechazada", value: "rechazada" },
        { label: "Anulada", value: "anulada" },
      ],
      admin: cell("QuoteStateCell"),
    },
    ...billFields("cotizaciones"),
    { name: "deliveryTime", label: "Tiempo de entrega", type: "text", admin: { disableListColumn: true, disableListFilter: true } },
    { name: "answeredByName", label: "Anotó la respuesta", type: "text", admin: { disableListColumn: true } },
    { name: "answeredAt", label: "Respuesta anotada el", type: "date", admin: { disableListColumn: true } },
    { name: "answerNote", label: "Nota de la respuesta", type: "text", admin: { disableListColumn: true, disableListFilter: true } },
  ],
};
