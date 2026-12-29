import type { Access, CollectionBeforeOperationHook, CollectionConfig } from "payload";
import { auditHooks } from "../audit/record";
import { nobody } from "../access";
import { canManageFinance } from "../roles";

export const financeAccess: Access = ({ req }) => canManageFinance(req.user);
export const hiddenFromFinance = ({ user }: { user: object | null }) => !canManageFinance(user);
export const FINANCE_GROUP = "Finanzas";

const MESSAGES: Record<string, string> = { "general:updatedSuccessfully": "Guardado.", "general:successfullyCreated": "Listo, se guardó." };
/** Los avisos generales del panel dicen que el sitio ya muestra el cambio: con el dinero, alarmaría. */
export const privateMessages: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation !== "create" && operation !== "update") return args;
  const original = req.t;
  req.t = ((key: string, vars?: Record<string, unknown>) => MESSAGES[key] ?? original(key as never, vars)) as typeof req.t;
  return args;
};

/**
 * Fichas de apoyo (cuentas, clientes, categorías…). No se borran, porque hay
 * movimientos que las usan: se desmarca "En uso" y dejan de ofrecerse.
 */
export function catalog(config: Omit<CollectionConfig, "access"> & { tracked: Parameters<typeof auditHooks>[0] }): CollectionConfig {
  const { tracked, ...collection } = config;
  const audit = auditHooks([...tracked, { name: "active", label: "En uso", format: (v) => (v ? "sí" : "no") }], "name");
  return {
    ...collection,
    defaultSort: "name",
    disableDuplicate: true,
    admin: { useAsTitle: "name", group: FINANCE_GROUP, hidden: hiddenFromFinance, hideAPIURL: true, ...collection.admin },
    access: { read: financeAccess, create: financeAccess, update: financeAccess, delete: nobody },
    hooks: { ...collection.hooks, beforeOperation: [privateMessages], ...audit },
    fields: [
      ...collection.fields,
      {
        name: "active",
        label: "En uso",
        type: "checkbox",
        defaultValue: true,
        index: true,
        admin: { position: "sidebar", description: "Desmárcalo para que deje de aparecer al registrar. No se borra nada.", components: { Cell: "/payload/admin/finance/cells#ActiveCell" } },
      },
    ],
  };
}
