import type { CollectionConfig } from "payload";
import { nobody } from "../../access";
import { financeAccess } from "../../finance/access";
import { closeEndpoints } from "../../finance/closeEndpoints";

const amount = (name: string, label: string) => ({ name, label, type: "number" as const, required: true });

/** Los meses cerrados de cada empresa, con sus totales y su PDF (finance/closing.ts). Se ven en «Cierre de mes». */
export const Closings: CollectionConfig = {
  slug: "cierres",
  labels: { singular: "Cierre de mes", plural: "Cierres de mes" },
  admin: { hidden: true, useAsTitle: "month" },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  endpoints: closeEndpoints,
  fields: [
    { name: "company", label: "Empresa", type: "relationship", relationTo: "empresas", required: true, index: true },
    // "2027-01"
    { name: "month", label: "Mes", type: "text", required: true, index: true },
    {
      name: "state",
      label: "Estado",
      type: "select",
      required: true,
      options: [
        { label: "Cerrado", value: "cerrado" },
        { label: "Reabierto", value: "reabierto" },
      ],
    },
    amount("income", "Ingresos"),
    amount("expense", "Gastos"),
    amount("result", "Resultado"),
    amount("contributed", "Aportes"),
    amount("withdrawn", "Retiros"),
    { name: "pdf", label: "PDF", type: "relationship", relationTo: "documentos", required: true },
    { name: "closedByName", label: "Cerró", type: "text", required: true },
    { name: "closedAt", label: "Cerrado el", type: "date", required: true },
    { name: "reopenedByName", label: "Reabrió", type: "text" },
    { name: "reopenedAt", label: "Reabierto el", type: "date" },
    { name: "reopenReason", label: "Motivo", type: "text" },
  ],
};

/** Qué movimientos ya se encontraron en el estado de cuenta (finance/reconcile.ts). */
export const Reconciliations: CollectionConfig = {
  slug: "conciliaciones",
  labels: { singular: "Conciliación", plural: "Conciliaciones" },
  admin: { hidden: true },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  fields: [
    // "cuenta:movimiento": impide marcar dos veces lo mismo
    { name: "key", type: "text", required: true, unique: true },
    { name: "account", label: "Cuenta", type: "relationship", relationTo: "cuentas", required: true, index: true },
    { name: "movement", label: "Movimiento", type: "relationship", relationTo: "movimientos", required: true, index: true },
    { name: "checkedByName", label: "Marcó", type: "text", required: true },
  ],
};
