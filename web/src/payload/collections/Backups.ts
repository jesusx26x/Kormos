import type { CollectionConfig } from "payload";
import { directionVerified, nobody } from "../access";
import { canManageFinance, isDirection } from "../roles";

/**
 * Resultado de cada respaldo automático. La fila la escribe scripts/respaldo.mts
 * después de recuperar la copia y comprobar que está completa.
 */
export const Backups: CollectionConfig = {
  slug: "respaldos",
  labels: { singular: "Respaldo", plural: "Respaldos" },
  defaultSort: "-createdAt",
  admin: {
    group: "Ajustes",
    hidden: ({ user }) => !isDirection(user) || !canManageFinance(user),
    hideAPIURL: true,
    useAsTitle: "name",
    defaultColumns: ["createdAt", "name", "size", "files"],
    description: "Copias de seguridad diarias, guardadas fuera del sitio y ya comprobadas.",
  },
  access: { read: directionVerified, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  fields: [
    { name: "name", label: "Copia", type: "text", required: true },
    { name: "size", label: "Tamaño de la base", type: "number", admin: { components: { Cell: "/payload/admin/cells#FileSizeCell" } } },
    { name: "files", label: "Archivos guardados", type: "number" },
  ],
};
