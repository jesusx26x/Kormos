import type { CollectionConfig, Field } from "payload";
import { directionOrSelf, directionVerified, directionVerifiedField, directionVerifiedOrSelf, nobodyField } from "../access";
import { auditHooks } from "../audit/record";
import { passwordResetEmail, SITE } from "../emails";
import { blockDeleteOwnOrLastDirector, protectRoles } from "../hooks";
import { phoneEndpoints } from "../phone/endpoints";
import { forgetPhones } from "../phone/phones";
import { isDirection, ROLES, type Role } from "../roles";
import { guardAccount, notifyAccount } from "../security/account";
import { twoStepEndpoints } from "../twoStep/endpoints";
import { checkBeforeLogin, requireCodeOnLogin } from "../twoStep/login";

const roleLabel = (value: unknown) => ROLES[value as Role]?.label ?? String(value);

/** Claves de la verificación en dos pasos: nunca salen por la API ni se cambian desde ella (solo twoStep/). */
const secret = (name: string, type: "text" | "number" | "json") =>
  ({ name, type, hidden: true, access: { read: nobodyField, create: nobodyField, update: nobodyField } }) as Field;

const audit = auditHooks(
  [
    { name: "name", label: "Nombre" },
    { name: "email", label: "Correo" },
    { name: "role", label: "Rol", format: roleLabel },
  ],
  "email",
);

export const Users: CollectionConfig = {
  slug: "usuarios",
  labels: { singular: "Usuario", plural: "Usuarios" },
  auth: {
    tokenExpiration: 60 * 60 * 12,
    // «Lax» y no «Strict»: con esa, un enlace al panel desde un correo se abriría sin la sesión
    cookies: { secure: SITE.startsWith("https://"), sameSite: "Lax" },
    // El bloqueo de Payload deja fuera a cualquiera con cinco intentos ajenos. El
    // límite de verdad es por origen (security/limits.ts); este queda de respaldo
    maxLoginAttempts: 1000,
    forgotPassword: {
      minRequestInterval: 10 * 60 * 1000,
      generateEmailSubject: () => passwordResetEmail("").subject,
      generateEmailHTML: (args) => passwordResetEmail(args?.token ?? "").html,
    },
  },
  admin: {
    useAsTitle: "email",
    group: "Ajustes",
    hidden: ({ user }) => !isDirection(user),
    hideAPIURL: true,
    defaultColumns: ["name", "email", "role", "twoStepEnabled"],
    description: "Quién entra al panel y qué puede hacer. Solo Dirección, con su verificación en dos pasos activa, puede crear usuarios y cambiar roles.",
  },
  access: { read: directionOrSelf, create: directionVerified, update: directionVerifiedOrSelf, delete: directionVerified, unlock: directionVerified },
  disableDuplicate: true,
  endpoints: [...twoStepEndpoints, ...phoneEndpoints],
  hooks: {
    ...audit,
    beforeOperation: [checkBeforeLogin, guardAccount],
    beforeLogin: [requireCodeOnLogin],
    beforeChange: [protectRoles],
    beforeDelete: [blockDeleteOwnOrLastDirector],
    afterChange: [...audit.afterChange, notifyAccount],
    afterDelete: [...audit.afterDelete, async ({ id, req }) => void (await forgetPhones(req.payload, Number(id), req))],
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
      access: { create: directionVerifiedField, update: directionVerifiedField },
      admin: {
        description: Object.values(ROLES)
          .map(({ label, help }) => `${label}: ${help}`)
          .join("\n"),
      },
    },
    {
      // No se guarda: solo sirve para confirmar quién hace el cambio (security/account.ts)
      name: "currentPassword",
      label: "Tu contraseña actual",
      type: "text",
      virtual: true,
      admin: { components: { Field: "/payload/admin/CurrentPassword#CurrentPasswordField" }, disableListColumn: true, disableListFilter: true },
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
