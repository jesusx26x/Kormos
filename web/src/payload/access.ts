import type { Access, FieldAccess } from "payload";
import { canEditSite, canManageFinance, isDirection } from "./roles";

/** Lectura pública (el sitio). */
export const anyone: Access = () => true;
export const nobody: Access = () => false;
export const nobodyField: FieldAccess = () => false;

/** Escritura del contenido del sitio. Tener sesión no basta: el personal que registra gastos también la tiene. */
export const siteEditor: Access = ({ req }) => canEditSite(req.user);

/** El sitio solo ve lo marcado como visible; quien edita el sitio lo ve todo. */
export const publishedOrSiteEditor: Access = ({ req }) => (canEditSite(req.user) ? true : { published: { equals: true } });

/** Para `admin.hidden`: saca del menú lo que la persona no puede editar. */
export const hiddenFromNonEditors = ({ user }: { user: object | null }) => !canEditSite(user);

export const direction: Access = ({ req }) => isDirection(req.user);
export const directionField: FieldAccess = ({ req }) => isDirection(req.user);

/** Bitácora y respaldos: Dirección con la verificación en dos pasos activa. */
export const directionVerified: Access = ({ req }) => isDirection(req.user) && canManageFinance(req.user);

/** Cada quien ve y cambia su propio usuario; Dirección, todos. */
export const directionOrSelf: Access = ({ req }) => {
  if (!req.user) return false;
  return isDirection(req.user) ? true : { id: { equals: req.user.id } };
};
