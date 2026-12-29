import type { CollectionConfig } from "payload";
import { nobody } from "../../access";
import { FINANCE_GROUP, financeAccess, hiddenFromFinance } from "../../finance/access";
import { movementEndpoints } from "../../finance/endpoints";
import { KINDS } from "../../finance/ledger";
import { CURRENCIES } from "../../finance/money";

export const METHODS = [
  { label: "Transferencia", value: "transferencia" },
  { label: "Efectivo", value: "efectivo" },
  { label: "Tarjeta", value: "tarjeta" },
  { label: "Cheque", value: "cheque" },
  { label: "Otra", value: "otra" },
];

const cell = (name: string) => ({ components: { Cell: `/payload/admin/finance/cells#${name}` } });

/**
 * Cada operación confirmada, tal como se registró. No se edita ni se borra: solo
 * cambia de estado (aprobar, anular) por finance/movements.ts, que escribe a la
 * vez en el libro y en la bitácora.
 */
export const Movements: CollectionConfig = {
  slug: "movimientos",
  labels: { singular: "Movimiento", plural: "Movimientos" },
  defaultSort: "-date",
  admin: {
    group: FINANCE_GROUP,
    hidden: hiddenFromFinance,
    hideAPIURL: true,
    useAsTitle: "concept",
    defaultColumns: ["concept", "date", "kind", "amount", "company", "account", "state"],
    listSearchableFields: ["concept", "receiptNumber", "reference", "supplierDocument", "notes"],
    description: "Todo lo que entró, salió o cambió de cuenta. Nada se borra: si hay un error, se corrige o se anula.",
    components: {
      beforeListTable: ["/payload/admin/finance/MovementsToolbar#MovementsToolbar"],
      views: { edit: { root: { Component: "/payload/admin/finance/MovementDetail#MovementDetail" } } },
    },
  },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  endpoints: movementEndpoints,
  fields: [
    { name: "concept", label: "Concepto", type: "text", required: true },
    { name: "date", label: "Fecha", type: "date", required: true, index: true, admin: { date: { pickerAppearance: "dayOnly" }, ...cell("DayCell") } },
    { name: "kind", label: "Tipo", type: "select", required: true, index: true, options: Object.entries(KINDS).map(([value, { label }]) => ({ label, value })) },
    { name: "amount", label: "Monto", type: "number", required: true, admin: cell("AmountCell") },
    { name: "currency", label: "Moneda", type: "select", required: true, options: Object.entries(CURRENCIES).map(([value, { label }]) => ({ label, value })) },
    { name: "rate", label: "Tasa", type: "number", required: true },
    { name: "company", label: "Empresa que paga o cobra", type: "relationship", relationTo: "empresas", required: true, index: true },
    { name: "account", label: "Cuenta", type: "relationship", relationTo: "cuentas", required: true, index: true },
    { name: "toCompany", label: "Empresa que recibe", type: "relationship", relationTo: "empresas" },
    { name: "toAccount", label: "Cuenta que recibe", type: "relationship", relationTo: "cuentas" },
    { name: "toAmount", label: "Monto recibido", type: "number", admin: { disableListColumn: true } },
    {
      name: "splits",
      label: "Reparto",
      type: "array",
      admin: { disableListColumn: true },
      fields: [
        { name: "company", label: "Empresa", type: "relationship", relationTo: "empresas", required: true },
        { name: "project", label: "Proyecto", type: "relationship", relationTo: "proyectos-clientes" },
        { name: "amount", label: "Monto", type: "number", required: true },
      ],
    },
    { name: "category", label: "Categoría", type: "relationship", relationTo: "categorias-finanzas", index: true },
    { name: "supplier", label: "Proveedor", type: "relationship", relationTo: "proveedores", index: true },
    { name: "client", label: "Cliente", type: "relationship", relationTo: "clientes", index: true },
    // El nombre también como texto: el apunte sigue completo si se borra el usuario
    { name: "partner", type: "relationship", relationTo: "usuarios", admin: { disableListColumn: true, disableListFilter: true } },
    { name: "partnerName", label: "Propietario", type: "text" },
    { name: "method", label: "Forma de pago", type: "select", options: METHODS },
    { name: "reference", label: "Referencia", type: "text" },
    { name: "supplierDocument", label: "Comprobante del proveedor", type: "text" },
    { name: "tax", label: "ITBIS incluido", type: "number", admin: cell("AmountCell") },
    { name: "notes", label: "Notas", type: "textarea" },
    { name: "documents", label: "Recibos", type: "relationship", relationTo: "documentos", hasMany: true, admin: { disableListColumn: true, disableListFilter: true } },
    { name: "hasDocument", label: "Tiene recibo", type: "checkbox", defaultValue: false, index: true },
    {
      name: "state",
      label: "Estado",
      type: "select",
      required: true,
      defaultValue: "confirmado",
      index: true,
      options: [
        { label: "Por aprobar", value: "por-aprobar" },
        { label: "Aprobado", value: "aprobado" },
        { label: "Confirmado", value: "confirmado" },
        { label: "Anulado", value: "anulado" },
      ],
      admin: cell("StateCell"),
    },
    { name: "invoice", label: "Factura", type: "relationship", relationTo: "facturas", index: true, admin: { disableListFilter: true } },
    { name: "payable", label: "Cuenta por pagar", type: "relationship", relationTo: "cuentas-por-pagar", index: true, admin: { disableListColumn: true, disableListFilter: true } },
    // En la moneda de la factura o de la cuenta por pagar: un cobro en pesos puede abonar a una factura en dólares
    { name: "applied", label: "Abonado", type: "number", admin: { disableListColumn: true, disableListFilter: true } },
    { name: "receiptNumber", label: "Número de recibo", type: "text", unique: true },
    { name: "receiptPdf", label: "Recibo en PDF", type: "relationship", relationTo: "documentos", admin: { disableListColumn: true, disableListFilter: true } },
    { name: "registeredBy", type: "relationship", relationTo: "usuarios", index: true, admin: { disableListColumn: true, disableListFilter: true } },
    { name: "registeredByName", label: "Registró", type: "text", required: true },
    { name: "approvedByName", label: "Aprobó", type: "text" },
    { name: "approvedAt", label: "Aprobado el", type: "date" },
    { name: "approvalNote", label: "Motivo de la aprobación", type: "text", admin: { disableListColumn: true } },
    { name: "voidedByName", label: "Anuló", type: "text" },
    { name: "voidedAt", label: "Anulado el", type: "date" },
    { name: "voidReason", label: "Motivo de la anulación", type: "text", admin: { disableListColumn: true } },
    { name: "replaces", label: "Corrige a", type: "relationship", relationTo: "movimientos", admin: { disableListColumn: true, disableListFilter: true } },
    { name: "replacedBy", label: "Corregido por", type: "relationship", relationTo: "movimientos", admin: { disableListColumn: true, disableListFilter: true } },
    // Un doble toque en "Guardar" manda la misma clave dos veces: la segunda no crea nada
    { name: "clientKey", type: "text", required: true, unique: true, admin: { hidden: true } },
  ],
};
