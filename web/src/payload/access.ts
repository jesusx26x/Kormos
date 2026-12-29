import type { Access, FieldAccess } from "payload";
import { canEditSite, canManageFinance, isDirection } from "./roles";

/** Lectura pública (el sitio). */
export const anyone: Access = () => true;
export const nobody: Access = () => false;
/** Un precio que no se muestra en el sitio tampoco sale por la API. */
export const shownPriceOrSiteEditor: FieldAccess = ({ req, doc }) => canEditSite(req.user) || doc?.showPrice === true;

export const nobodyField: FieldAccess = () => false;

/** Escritura del contenido del sitio. Tener sesión no basta: el personal que registra gastos también la tiene. */
export const siteEditor: Access = ({ req }) => canEditSite(req.user);

/** El sitio solo ve lo marcado como visible; quien edita el sitio lo ve todo. */
export const publishedOrSiteEditor: Access = ({ req }) => (canEditSite(req.user) ? true : { published: { equals: true } });

/** Para `admin.hidden`: saca del menú lo que la persona no puede editar. */
export const hiddenFromNonEditors = ({ user }: { user: object | null }) => !canEditSite(user);

const verified = (user: object | null) => isDirection(user) && canManageFinance(user);

/** Usuarios, bitácora y respaldos: Dirección con la verificación en dos pasos activa. */
export const directionVerified: Access = ({ req }) => verified(req.user);
export const directionVerifiedField: FieldAccess = ({ req }) => verified(req.user);

/** Cada quien ve su propio usuario; Dirección, todos. */
export const directionOrSelf: Access = ({ req }) => {
  if (!req.user) return false;
  return isDirection(req.user) ? true : { id: { equals: req.user.id } };
};

/** Cada quien cambia su propio usuario; los demás, solo Dirección con sus dos pasos: quien cambia usuarios puede darse cualquier permiso. */
export const directionVerifiedOrSelf: Access = ({ req }) => {
  if (!req.user) return false;
  return verified(req.user) ? true : { id: { equals: req.user.id } };
};
