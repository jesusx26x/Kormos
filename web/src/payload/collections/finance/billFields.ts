import type { Field } from "payload";
import { CURRENCIES } from "../../finance/money";

export const cell = (name: string) => ({ components: { Cell: `/payload/admin/finance/cells#${name}` } });

/** Los campos que comparten cotizaciones y facturas: lo que se cobra y quién hizo cada paso. */
export const billFields = (self: "cotizaciones" | "facturas"): Field[] => [
  { name: "company", label: "Empresa", type: "relationship", relationTo: "empresas", required: true, index: true },
  { name: "client", label: "Cliente", type: "relationship", relationTo: "clientes", index: true },
  // Copia para buscar: el buscador de la lista no entra en las relaciones
  { name: "clientName", label: "Nombre del cliente", type: "text", admin: { disableListColumn: true } },
  { name: "project", label: "Proyecto", type: "relationship", relationTo: "proyectos-clientes", index: true },
  { name: "date", label: "Fecha", type: "date", index: true, admin: { date: { pickerAppearance: "dayOnly" }, ...cell("DayCell") } },
  { name: "dueDate", label: "Vence", type: "date", index: true, admin: { date: { pickerAppearance: "dayOnly" }, ...cell("DayCell") } },
  { name: "currency", label: "Moneda", type: "select", required: true, defaultValue: "DOP", options: Object.entries(CURRENCIES).map(([value, { label }]) => ({ label, value })) },
  {
    name: "lines",
    label: "Líneas",
    type: "array",
    admin: { disableListColumn: true, disableListFilter: true },
    fields: [
      { name: "description", label: "Descripción", type: "textarea", required: true },
      { name: "quantity", label: "Cantidad", type: "number", required: true },
      { name: "unitPrice", label: "Precio", type: "number", required: true },
      { name: "amount", label: "Importe", type: "number", required: true },
    ],
  },
  {
    name: "discountType",
    label: "Tipo de descuento",
    type: "select",
    required: true,
    defaultValue: "monto",
    options: [
      { label: "Monto", value: "monto" },
      { label: "Porcentaje", value: "porcentaje" },
    ],
    admin: { disableListColumn: true, disableListFilter: true },
  },
  { name: "discountValue", type: "number", required: true, defaultValue: 0, admin: { disableListColumn: true, disableListFilter: true } },
  { name: "subtotal", label: "Subtotal", type: "number", required: true, admin: cell("AmountCell") },
  { name: "discount", label: "Descuento", type: "number", required: true, admin: cell("AmountCell") },
  { name: "total", label: "Total", type: "number", required: true, admin: cell("AmountCell") },
  { name: "depositPercent", label: "Anticipo (%)", type: "number", admin: { disableListColumn: true } },
  { name: "terms", label: "Condiciones de pago", type: "textarea", admin: { disableListColumn: true } },
  { name: "notes", label: "Observaciones", type: "textarea", admin: { disableListColumn: true } },
  // Lo que decía al emitirse. El PDF sale de aquí, aunque después cambien los datos del cliente o de la empresa
  { name: "snapshot", type: "json", admin: { hidden: true, disableListColumn: true, disableListFilter: true } },
  { name: "pdf", label: "PDF", type: "relationship", relationTo: "documentos", admin: { disableListColumn: true, disableListFilter: true } },
  { name: "createdByName", label: "Creó", type: "text", required: true },
  { name: "issuedByName", label: "Emitió", type: "text" },
  { name: "issuedAt", label: "Emitida el", type: "date" },
  { name: "voidedByName", label: "Anuló", type: "text" },
  { name: "voidedAt", label: "Anulada el", type: "date" },
  { name: "voidReason", label: "Motivo de la anulación", type: "text", admin: { disableListColumn: true } },
  { name: "lastSentTo", label: "Enviada a", type: "text" },
  { name: "lastSentAt", label: "Enviada el", type: "date" },
  { name: "replaces", label: "Corrige a", type: "relationship", relationTo: self, admin: { disableListColumn: true, disableListFilter: true } },
  { name: "replacedBy", label: "Corregida por", type: "relationship", relationTo: self, admin: { disableListColumn: true, disableListFilter: true } },
  { name: "clientKey", type: "text", required: true, unique: true, admin: { hidden: true } },
];
