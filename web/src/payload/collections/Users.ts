import type { CollectionConfig, Field } from "payload";
import { direction, directionField, directionOrSelf, nobodyField } from "../access";
import { auditHooks } from "../audit/record";
import { blockDeleteOwnOrLastDirector, protectRoles } from "../hooks";
import { isDirection, ROLES, type Role } from "../roles";
import { twoStepEndpoints } from "../twoStep/endpoints";
import { checkCodeBeforeLogin, requireCodeOnLogin } from "../twoStep/login";

const roleLabel = (value: unknown) => ROLES[value as Role]?.label ?? String(value);

/** Claves de la verificación en dos pasos: nunca salen por la API ni se cambian desde ella (solo twoStep/). */
const secret = (name: string, type: "text" | "number" | "json") =>
  ({ name, type, hidden: true, access: { read: nobodyField, create: nobodyField, update: nobodyField } }) as Field;

export const Users: CollectionConfig = {
  slug: "usuarios",
  labels: { singular: "Usuario", plural: "Usuarios" },
  auth: { tokenExpiration: 60 * 60 * 12 },
  admin: {
    useAsTitle: "email",
    group: "Ajustes",
    hidden: ({ user }) => !isDirection(user),
    hideAPIURL: true,
    defaultColumns: ["name", "email", "role", "twoStepEnabled"],
    description: "Quién entra al panel y qué puede hacer. Solo Dirección puede crear usuarios y cambiar roles.",
  },
  access: { read: directionOrSelf, create: direction, update: directionOrSelf, delete: direction, unlock: direction },
  disableDuplicate: true,
  endpoints: twoStepEndpoints,
  hooks: {
    beforeOperation: [
      checkCodeBeforeLogin,
      ({ args, operation, req }) => {
        if (operation === "update" && (args as { data?: { password?: unknown } }).data?.password) req.context.passwordChanged = true;
        return args;
      },
    ],
    beforeLogin: [requireCodeOnLogin],
    beforeChange: [protectRoles],
    beforeDelete: [blockDeleteOwnOrLastDirector],
    ...auditHooks(
      [
        { name: "name", label: "Nombre" },
        { name: "email", label: "Correo" },
        { name: "role", label: "Rol", format: roleLabel },
      ],
      "email",
    ),
  },
  fields: [
    { name: "name", label: "Nombre", type: "text", admin: { description: "El nombre con el que te saluda el inicio del panel." } },
    {
      name: "role",
      label: "Rol",
      type: "select",
      required: true,
      // El que menos puede: si alguien olvida escogerlo, no se abre nada de más
      defaultValue: "personal",
      index: true,
      options: Object.entries(ROLES).map(([value, { label }]) => ({ label, value })),
      access: { create: directionField, update: directionField },
      admin: {
        description: Object.values(ROLES)
          .map(({ label, help }) => `${label}: ${help}`)
          .join("\n"),
      },
    },
    {
      name: "twoStepEnabled",
      label: "Verificación en dos pasos",
      type: "checkbox",
      defaultValue: false,
      access: { create: nobodyField, update: nobodyField },
      admin: { components: { Field: "/payload/admin/TwoStep#TwoStepField", Cell: "/payload/admin/cells#TwoStepCell" } },
    },
    secret("twoStepSecret", "text"),
    secret("twoStepPending", "text"),
    secret("twoStepRecovery", "json"),
    secret("twoStepLastStep", "number"),
  ],
};
