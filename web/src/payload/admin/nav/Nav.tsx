import type { ServerProps } from "payload";
import { canEditSite, canManageFinance, canRecordExpenses, isDirection } from "../../roles";
import { isBrand, rememberedBrand, type Company } from "./menu";
import { NavMenu } from "./NavMenu";

/** El menú de la izquierda. Aquí se decide qué puede ver cada quien; el resto pasa en el navegador. */
export async function Nav({ payload, req, user }: ServerProps & { req?: { headers: Headers } }) {
  if (!user) return null;
  const finance = canManageFinance(user);
  const companies = finance
    ? (await payload.find({ collection: "empresas", where: { active: { equals: true } }, pagination: false, depth: 0, overrideAccess: true })).docs.flatMap((c): Company[] => (isBrand(c.brand) ? [{ id: c.id, brand: c.brand }] : []))
    : [];
  return (
    <NavMenu
      companies={companies}
      remembered={req ? rememberedBrand(req.headers) : null}
      can={{ site: canEditSite(user), finance, record: canRecordExpenses(user), settings: isDirection(user) }}
      name={user.name?.trim() || user.email || ""}
    />
  );
}
