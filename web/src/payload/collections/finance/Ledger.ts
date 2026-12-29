import type { CollectionConfig } from "payload";
import { nobody } from "../../access";
import { financeAccess } from "../../finance/access";
import { BOOKS, KINDS } from "../../finance/ledger";

/**
 * El libro único (finance/ledger.ts). Solo lo escribe el servidor al registrar o
 * anular, y nunca se cambia: en PostgreSQL lo impide la propia base (ver la
 * migración). No sale en el menú: se consulta desde el panel y los movimientos.
 */
export const Ledger: CollectionConfig = {
  slug: "libro",
  labels: { singular: "Línea del libro", plural: "Libro" },
  admin: { hidden: true },
  access: { read: financeAccess, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  fields: [
    // "12:0" o "12:0:R" si es la anulación: impide escribir dos veces lo mismo
    { name: "key", type: "text", required: true, unique: true },
    { name: "movement", type: "relationship", relationTo: "movimientos", required: true, index: true },
    { name: "kind", type: "select", required: true, options: Object.keys(KINDS) },
    { name: "book", type: "select", required: true, index: true, options: [...BOOKS] },
    { name: "date", type: "date", required: true, index: true },
    { name: "company", type: "relationship", relationTo: "empresas", required: true, index: true },
    { name: "counterparty", type: "relationship", relationTo: "empresas" },
    { name: "account", type: "relationship", relationTo: "cuentas", index: true },
    { name: "project", type: "relationship", relationTo: "proyectos-clientes", index: true },
    { name: "category", type: "relationship", relationTo: "categorias-finanzas", index: true },
    { name: "amount", type: "number", required: true },
    { name: "native", type: "number" },
    { name: "currency", type: "text" },
    { name: "reversal", type: "checkbox", defaultValue: false },
  ],
};
