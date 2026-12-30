import type { CollectionConfig } from "payload";
import { directionVerified, nobody } from "../access";
import { canManageFinance, isDirection } from "../roles";

/**
 * Quién hizo qué y cuándo. Solo la escribe el servidor (audit/record.ts) y
 * nadie la cambia ni la borra: en PostgreSQL lo impide además la propia base
 * (ver la migración). Guarda el correo como texto, no como relación, para que
 * el apunte sobreviva si se borra el usuario.
 */
export const AuditLog: CollectionConfig = {
  slug: "bitacora",
  labels: { singular: "Apunte", plural: "Historial de cambios" },
  defaultSort: "-createdAt",
  admin: {
    group: "Ajustes",
    hidden: ({ user }) => !isDirection(user) || !canManageFinance(user),
    hideAPIURL: true,
    useAsTitle: "docTitle",
    defaultColumns: ["createdAt", "userEmail", "action", "docTitle", "summary"],
    listSearchableFields: ["userEmail", "docTitle", "summary"],
    description: "Registro de entradas y cambios. No se puede editar ni borrar.",
  },
  access: { read: directionVerified, create: nobody, update: nobody, delete: nobody },
  disableDuplicate: true,
  fields: [
    {
      name: "action",
      label: "Qué hizo",
      type: "select",
      required: true,
      index: true,
      options: [
        { label: "Entró al panel", value: "entrada" },
        { label: "Creó", value: "crear" },
        { label: "Modificó", value: "modificar" },
        { label: "Borró", value: "borrar" },
        { label: "Aprobó", value: "aprobar" },
        { label: "Anuló", value: "anular" },
        { label: "Recuperó su contraseña", value: "clave" },
        { label: "Verificación en dos pasos", value: "dos-pasos" },
      ],
    },
    { name: "userEmail", label: "Quién", type: "text", required: true, index: true },
    { name: "docTitle", label: "Sobre", type: "text" },
    { name: "summary", label: "Detalle", type: "textarea" },
    { name: "userId", type: "number", index: true, admin: { hidden: true } },
    { name: "collectionSlug", type: "text", required: true, index: true, admin: { hidden: true } },
    { name: "docId", type: "text", required: true, index: true, admin: { hidden: true } },
    { name: "changes", type: "json", admin: { hidden: true } },
  ],
};
