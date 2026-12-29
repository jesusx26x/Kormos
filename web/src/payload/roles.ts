// Sin dependencias de servidor: también lo usa el panel en el navegador

/** Qué puede hacer cada persona en el panel. Se asigna en Ajustes → Usuarios. */
export const ROLES = {
  direccion: { label: "Dirección", help: "Todo el sitio, todas las finanzas y los usuarios del panel." },
  administracion: { label: "Administración", help: "Finanzas: cotiza, factura y registra ingresos y gastos. No edita el sitio." },
  personal: { label: "Personal autorizado", help: "Solo registra gastos y ve los suyos. No edita el sitio." },
  sitio: { label: "Editor del sitio", help: "Edita el contenido del sitio. No ve las finanzas ni los usuarios." },
} as const;

export type Role = keyof typeof ROLES;

type MaybeUser = object | null | undefined;

/** El rol de quien pide algo. Sin sesión, o con un valor desconocido, no hay rol. */
export function roleOf(user: MaybeUser): Role | null {
  const role = user && "role" in user ? user.role : null;
  return typeof role === "string" && Object.hasOwn(ROLES, role) ? (role as Role) : null;
}

const hasTwoStep = (user: MaybeUser) => Boolean(user && "twoStepEnabled" in user && user.twoStepEnabled === true);

export const isDirection = (user: MaybeUser) => roleOf(user) === "direccion";

export const canEditSite = (user: MaybeUser) => isDirection(user) || roleOf(user) === "sitio";

/** Roles que ven dinero de las empresas: solo entran a finanzas con la verificación en dos pasos activa. */
export const needsTwoStep = (user: MaybeUser) => isDirection(user) || roleOf(user) === "administracion";

/** Ve y maneja las finanzas completas. */
export const canManageFinance = (user: MaybeUser) => needsTwoStep(user) && hasTwoStep(user);

/** Registra gastos y sube recibos (el personal autorizado, además de quien maneja las finanzas). */
export const canRecordExpenses = (user: MaybeUser) => canManageFinance(user) || roleOf(user) === "personal";
